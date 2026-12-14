import {
  checkUndoTravel,
  hashUndoPrefix,
  stringifyAuditValue,
  summarizeAuditValue,
  type AuditSource,
  type UndoOwnership,
} from '@/lib/auditCore';
import {getAuditRetention} from '@/lib/pluginSettings';
import {
  AuditStore,
  type AuditOperationDetails,
  type AuditOperationSummary,
  type AuditPage,
  type AuditQuery,
  type AuditUndoEntryDetail,
  type AuditUndoPoint,
} from '@/lib/auditStore';

function openProjectByUuid(uuid: string): ModelProject | null {
  const matches = ModelProject.all.filter(project => project.uuid === uuid);
  if (matches.length > 1) {
    throw new Error(`Project UUID "${uuid}" is duplicated across open tabs.`);
  }
  return matches[0] ?? null;
}

export type {AuditSource, AuditStatus} from '@/lib/auditCore';
export type {
  AuditOperationDetails,
  AuditOperationSummary,
  AuditPage,
  AuditQuery,
  AuditUndoEntryDetail,
  AuditUndoPoint,
} from '@/lib/auditStore';

const PRUNE_INTERVAL = 100;

export interface AuditTravelPlan {
  operationId: string;
  phase: 'before' | 'after';
  valid: boolean;
  reason?: string;
  projectId: string | null;
  projectName: string | null;
  currentIndex: number;
  targetIndex: number;
  direction: 'undo' | 'redo' | 'none';
  steps: number;
  unsafeCount: number;
  unsafeActions: string[];
}

export type AuditChange =
  | {type: 'records'; operationId?: string}
  | {type: 'project'; projectId: string | null}
  | {type: 'settings'}
  | {type: 'storage'; persistent: boolean; message?: string};

interface RuntimeUndoSnapshot {
  point: AuditUndoPoint;
  entryIds: string[];
}

export interface AuditOperationHandle {
  id: string;
}

interface ActiveOperation {
  summary: AuditOperationSummary;
  details: AuditOperationDetails;
  beforeRuntime: RuntimeUndoSnapshot;
  observedEntryIds: Set<string>;
}

interface BeginOperationOptions {
  source: AuditSource;
  toolName: string;
  title: string;
  args?: unknown;
  readOnly?: boolean;
}

function createId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random()
    .toString(36)
    .slice(2)}`;
}

export class AuditConfirmationRequiredError extends Error {
  constructor(public readonly plan: AuditTravelPlan) {
    super(
      'This history move crosses user or unknown edits and requires confirmation.',
    );
    this.name = 'AuditConfirmationRequiredError';
  }
}

class AuditManager {
  readonly runtimeId = createId();
  private readonly listeners = new Set<(change: AuditChange) => void>();
  private readonly store = new AuditStore((persistent, message) => {
    this.emit({type: 'storage', persistent, message});
  });
  private readonly activeOperations = new Map<string, ActiveOperation>();
  private nativeOwner?: ActiveOperation;
  private readonly entryIds = new WeakMap<object, string>();
  private readonly ownershipByProject = new Map<
    string,
    Map<string, UndoOwnership>
  >();
  private readonly blockbenchListeners: Array<{
    event: string;
    callback: (data: any) => void;
  }> = [];
  private writeQueue: Promise<void> = Promise.resolve();
  private completedSincePrune = 0;
  private setupComplete = false;

  setup(): void {
    if (this.setupComplete) return;
    this.setupComplete = true;
    this.listen('finished_edit', () => this.onFinishedEdit());
    this.listen('finished_selection_change', () => this.onFinishedEdit());
    this.listen('select_project', () => {
      this.emit({type: 'project', projectId: Project?.uuid ?? null});
    });

    void this.store.ready().then(
      () => this.emit({type: 'storage', persistent: true}),
      error =>
        this.emit({
          type: 'storage',
          persistent: false,
          message: error instanceof Error ? error.message : String(error),
        }),
    );
  }

  teardown(): void {
    const api = Blockbench as unknown as {
      removeListener(event: string, callback: (data: any) => void): void;
    };
    for (const {event, callback} of this.blockbenchListeners.splice(0)) {
      api.removeListener(event, callback);
    }
    this.activeOperations.clear();
    this.nativeOwner = undefined;
    this.listeners.clear();
    this.store.close();
    this.setupComplete = false;
  }

  private listen(event: string, callback: (data: any) => void): void {
    const api = Blockbench as unknown as {
      on(event: string, callback: (data: any) => void): void;
    };
    api.on(event, callback);
    this.blockbenchListeners.push({event, callback});
  }

  subscribe(listener: (change: AuditChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(change: AuditChange): void {
    for (const listener of this.listeners) {
      try {
        listener(change);
      } catch {
        // A panel subscriber must never break MCP operations.
      }
    }
  }

  isPersistent(): boolean {
    return this.store.isPersistent();
  }

  queryPage(query: AuditQuery): Promise<AuditPage> {
    return this.store.query(query);
  }

  getDetails(id: string): Promise<AuditOperationDetails | undefined> {
    return this.store.getDetails(id);
  }

  async clearHistory(): Promise<void> {
    await this.store.clear();
    this.emit({type: 'records'});
  }

  settingsChanged(): void {
    this.emit({type: 'settings'});
    this.enqueueWrite(() => this.store.prune(this.retentionLimit()));
  }

  beginMcpOperation(options: {
    toolName: string;
    title: string;
    args: unknown;
    readOnly: boolean;
  }): AuditOperationHandle {
    return this.beginOperation({
      source: 'mcp',
      toolName: options.toolName,
      title: options.title,
      args: options.args,
      readOnly: options.readOnly,
    });
  }

  finishMcpOperation(
    handle: AuditOperationHandle,
    result?: unknown,
    error?: unknown,
  ): void {
    this.finishOperation(handle, result, error);
  }

  private beginOperation(options: BeginOperationOptions): AuditOperationHandle {
    const id = createId();
    const startedAt = Date.now();
    const readOnly = options.readOnly ?? false;
    const beforeRuntime = this.captureUndoSnapshot(
      Project ?? null,
      undefined,
      !readOnly,
    );
    const summary: AuditOperationSummary = {
      id,
      sortKey: `${startedAt.toString().padStart(13, '0')}:${id}`,
      runtimeId: this.runtimeId,
      source: options.source,
      status: 'running',
      toolName: options.toolName,
      title: options.title,
      startedAt,
      finishedAt: null,
      durationMs: null,
      readOnly,
      projectId: beforeRuntime.point.projectId,
      projectName: beforeRuntime.point.projectName,
      argumentsSummary: summarizeAuditValue(options.args ?? {}),
      resultSummary: '',
      errorSummary: '',
      before: beforeRuntime.point,
      after: beforeRuntime.point,
      undoEntryCount: 0,
      undoDelta: 0,
      reversible: false,
      searchText: '',
    };
    const details: AuditOperationDetails = {
      id,
      argumentsText: stringifyAuditValue(options.args ?? {}),
      resultText: '',
      errorText: '',
      undoEntries: [],
    };
    this.refreshSearchText(summary);
    const active: ActiveOperation = {
      summary,
      details,
      beforeRuntime,
      observedEntryIds: new Set<string>(),
    };
    this.activeOperations.set(id, active);
    this.persist(active);
    return {id};
  }

  private finishOperation(
    handle: AuditOperationHandle,
    result?: unknown,
    error?: unknown,
  ): void {
    const active = this.activeOperations.get(handle.id);
    if (!active) return;
    const afterRuntime = this.captureUndoSnapshot(
      Project ?? null,
      undefined,
      !active.summary.readOnly,
    );
    const finishedAt = Date.now();
    const sameProject =
      active.beforeRuntime.point.projectId !== null &&
      active.beforeRuntime.point.projectId === afterRuntime.point.projectId;

    active.summary.status = error === undefined ? 'success' : 'error';
    active.summary.finishedAt = finishedAt;
    active.summary.durationMs = Math.max(
      0,
      finishedAt - active.summary.startedAt,
    );
    active.summary.after = afterRuntime.point;
    active.summary.projectId =
      afterRuntime.point.projectId ?? active.beforeRuntime.point.projectId;
    active.summary.projectName =
      afterRuntime.point.projectName ?? active.beforeRuntime.point.projectName;
    active.summary.resultSummary =
      error === undefined ? summarizeAuditValue(result ?? '') : '';
    active.summary.errorSummary =
      error === undefined ? '' : summarizeAuditValue(error);
    active.summary.undoEntryCount = active.observedEntryIds.size;
    if (!sameProject) active.summary.undoDelta = 0;
    active.summary.reversible =
      !active.summary.readOnly &&
      sameProject &&
      active.beforeRuntime.point.runtimeId === this.runtimeId &&
      active.summary.undoDelta !== 0;
    active.details.resultText =
      error === undefined ? stringifyAuditValue(result ?? '') : '';
    active.details.errorText =
      error === undefined ? '' : stringifyAuditValue(error);
    active.details.undoEntries = this.describeEntries(
      active.summary.projectId,
      afterRuntime,
      active.observedEntryIds,
    );
    this.refreshSearchText(active.summary);

    this.activeOperations.delete(handle.id);
    this.persist(active);
    this.completedSincePrune += 1;
    if (this.completedSincePrune >= PRUNE_INTERVAL) {
      this.completedSincePrune = 0;
      this.enqueueWrite(() => this.store.prune(this.retentionLimit()));
    }
  }

  private refreshSearchText(summary: AuditOperationSummary): void {
    summary.searchText = [
      summary.toolName,
      summary.title,
      summary.projectName ?? '',
      summary.argumentsSummary,
      summary.resultSummary,
      summary.errorSummary,
      summary.source,
      summary.status,
    ]
      .join(' ')
      .toLocaleLowerCase();
  }

  private persist(active: ActiveOperation): void {
    const summary = {...active.summary};
    const details = {
      ...active.details,
      undoEntries: active.details.undoEntries.map(entry => ({...entry})),
    };
    this.enqueueWrite(async () => {
      await this.store.put(summary, details);
      this.emit({type: 'records', operationId: summary.id});
    });
  }

  private enqueueWrite(task: () => Promise<void>): void {
    this.writeQueue = this.writeQueue.then(task, task).catch(() => undefined);
  }

  private entryId(entry: UndoEntry): string {
    const object = entry as unknown as object;
    let id = this.entryIds.get(object);
    if (!id) {
      id = createId();
      this.entryIds.set(object, id);
    }
    return id;
  }

  private captureUndoSnapshot(
    project: ModelProject | null,
    indexOverride?: number,
    includeHistory = true,
  ): RuntimeUndoSnapshot {
    if (!project) {
      return {
        point: {
          runtimeId: this.runtimeId,
          projectId: null,
          projectName: null,
          index: 0,
          total: 0,
          prefixHash: hashUndoPrefix([]),
          appliedEntryId: null,
          redoEntryId: null,
        },
        entryIds: [],
      };
    }
    const history = project.undo?.history ?? [];
    const index = Math.max(
      0,
      Math.min(history.length, indexOverride ?? project.undo?.index ?? 0),
    );
    if (!includeHistory) {
      return {
        point: {
          runtimeId: this.runtimeId,
          projectId: project.uuid,
          projectName: project.name || 'Untitled',
          index,
          total: history.length,
          // Read-only records are not restore points. Avoid hashing the full
          // Undo prefix merely to display their project and history position.
          prefixHash: 'read-only',
          appliedEntryId: null,
          redoEntryId: null,
        },
        entryIds: [],
      };
    }
    const entryIds = history.map(entry => this.entryId(entry));
    return {
      point: {
        runtimeId: this.runtimeId,
        projectId: project.uuid,
        projectName: project.name || 'Untitled',
        index,
        total: history.length,
        prefixHash: hashUndoPrefix(entryIds.slice(0, index)),
        appliedEntryId: index > 0 ? (entryIds[index - 1] ?? null) : null,
        redoEntryId: index < entryIds.length ? (entryIds[index] ?? null) : null,
      },
      entryIds,
    };
  }

  private getOwnership(projectId: string): Map<string, UndoOwnership> {
    let ownership = this.ownershipByProject.get(projectId);
    if (!ownership) {
      ownership = new Map<string, UndoOwnership>();
      this.ownershipByProject.set(projectId, ownership);
    }
    return ownership;
  }

  private retentionLimit(): number {
    return getAuditRetention();
  }

  /**
   * Undo events are synchronous. Drop attribution as soon as the tool yields
   * so manual edits during a file read never inherit its ownership.
   */
  recordEdits<T>(handle: AuditOperationHandle | undefined, run: () => T): T {
    const active = handle && this.activeOperations.get(handle.id);
    if (!active || active.summary.readOnly || this.nativeOwner === active)
      return run();

    const previous = this.nativeOwner;
    const project = Project;
    const index = project?.undo?.index ?? 0;
    this.nativeOwner = active;
    try {
      return run();
    } finally {
      this.nativeOwner = previous;
      if (project && project === Project) {
        active.summary.undoDelta += (project.undo?.index ?? 0) - index;
      }
    }
  }

  private onFinishedEdit(): void {
    const project = Project ?? null;
    if (!project) return;
    const history = project.undo?.history ?? [];
    const index = project.undo?.index ?? 0;
    const entry = history[index - 1];
    if (!entry) return;
    const entryId = this.entryId(entry);
    const active = this.nativeOwner;
    if (active && active.summary.projectId === project.uuid) {
      active.observedEntryIds.add(entryId);
      this.getOwnership(project.uuid).set(entryId, {
        source: active.summary.source,
        operationId: active.summary.id,
      });
      return;
    }

    this.getOwnership(project.uuid).set(entryId, {source: 'user'});
  }

  private describeEntries(
    projectId: string | null,
    snapshot: RuntimeUndoSnapshot,
    entryIds: ReadonlySet<string>,
  ): AuditUndoEntryDetail[] {
    if (!projectId || entryIds.size === 0) return [];
    const project = openProjectByUuid(projectId);
    if (!project) return [];
    const ownership = this.getOwnership(projectId);
    const details: AuditUndoEntryDetail[] = [];
    project.undo.history.forEach((entry, index) => {
      const id = snapshot.entryIds[index] ?? this.entryId(entry);
      if (!entryIds.has(id)) return;
      details.push({
        id,
        action: entry.action || 'unnamed edit',
        type: entry.type || 'edit',
        time: entry.time || 0,
        ownerSource: ownership.get(id)?.source ?? 'unknown',
      });
    });
    return details;
  }

  async planTravel(
    operationId: string,
    phase: 'before' | 'after',
  ): Promise<AuditTravelPlan> {
    const summary = await this.store.getSummary(operationId);
    if (!summary)
      return this.invalidPlan(operationId, phase, 'Audit operation not found.');
    if (summary.readOnly) {
      return this.invalidPlan(
        operationId,
        phase,
        'Read-only operations do not create restorable Undo states.',
        phase === 'before' ? summary.before : summary.after,
      );
    }
    const targetPoint = phase === 'before' ? summary.before : summary.after;
    if (!targetPoint.projectId) {
      return this.invalidPlan(
        operationId,
        phase,
        'This operation is not attached to a model project.',
      );
    }
    if (
      targetPoint.runtimeId !== this.runtimeId ||
      summary.runtimeId !== this.runtimeId
    ) {
      return this.invalidPlan(
        operationId,
        phase,
        'This restore point expired after the plugin or Blockbench restarted.',
        targetPoint,
      );
    }
    const project = openProjectByUuid(targetPoint.projectId);
    if (!project) {
      return this.invalidPlan(
        operationId,
        phase,
        'The model project is no longer open.',
        targetPoint,
      );
    }
    const current = this.captureUndoSnapshot(project);
    const ownership = this.getOwnership(project.uuid);
    const check = checkUndoTravel({
      currentEntryIds: current.entryIds,
      currentIndex: current.point.index,
      targetIndex: targetPoint.index,
      targetPrefixHash: targetPoint.prefixHash,
      ownership,
    });
    const unsafeActions = check.unsafeEntryIds.map(entryId => {
      const index = current.entryIds.indexOf(entryId);
      return project.undo.history[index]?.action || 'unknown edit';
    });
    return {
      operationId,
      phase,
      valid: check.compatible,
      reason: check.reason,
      projectId: project.uuid,
      projectName: project.name || 'Untitled',
      currentIndex: current.point.index,
      targetIndex: targetPoint.index,
      direction: check.direction,
      steps: check.steps,
      unsafeCount: check.unsafeEntryIds.length,
      unsafeActions,
    };
  }

  async applyTravel(
    operationId: string,
    phase: 'before' | 'after',
    allowUnsafe = false,
  ): Promise<AuditTravelPlan> {
    const plan = await this.planTravel(operationId, phase);
    if (!plan.valid)
      throw new Error(
        plan.reason || 'This history state is no longer available.',
      );
    if (plan.unsafeCount > 0 && !allowUnsafe)
      throw new AuditConfirmationRequiredError(plan);
    if (!plan.projectId)
      throw new Error('The history record has no model project.');
    const project = openProjectByUuid(plan.projectId);
    if (!project) throw new Error('The model project is no longer open.');
    if (!project.selected && !project.select()) {
      throw new Error(`Blockbench refused to select model "${project.name}".`);
    }
    if (plan.steps === 0) return plan;

    const handle = this.beginOperation({
      source: 'panel',
      toolName: `audit_restore_${phase}`,
      title: `${phase === 'before' ? 'Restore before' : 'Restore after'} recorded operation`,
      args: {operationId, phase, allowUnsafe},
      readOnly: false,
    });
    try {
      this.recordEdits(handle, () => {
        for (let step = 0; step < plan.steps; step += 1) {
          if (plan.direction === 'undo') project.undo.undo();
          else if (plan.direction === 'redo') project.undo.redo();
        }
      });
      if (project.undo.index !== plan.targetIndex) {
        throw new Error(
          'Blockbench stopped before reaching the requested restore point.',
        );
      }
      this.finishOperation(handle, {
        project: project.name,
        direction: plan.direction,
        steps: plan.steps,
        targetIndex: plan.targetIndex,
      });
      return plan;
    } catch (error) {
      this.finishOperation(handle, undefined, error);
      throw error;
    }
  }

  private invalidPlan(
    operationId: string,
    phase: 'before' | 'after',
    reason: string,
    point?: AuditUndoPoint,
  ): AuditTravelPlan {
    return {
      operationId,
      phase,
      valid: false,
      reason,
      projectId: point?.projectId ?? null,
      projectName: point?.projectName ?? null,
      currentIndex: 0,
      targetIndex: point?.index ?? 0,
      direction: 'none',
      steps: 0,
      unsafeCount: 0,
      unsafeActions: [],
    };
  }
}

export const auditManager = new AuditManager();
