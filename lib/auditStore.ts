import type {AuditSource, AuditStatus} from '@/lib/auditCore';
import {DEFAULT_AUDIT_RETENTION} from '@/lib/pluginSettings';
import {LEGACY_AUDIT_DATABASE_NAME} from '@/lib/brandingMigration';

const DATABASE_NAME = 'blockbench_mcp_audit';
const DATABASE_VERSION = 1;
const OPERATIONS_STORE = 'operations';
const DETAILS_STORE = 'details';

export interface AuditUndoPoint {
  runtimeId: string;
  projectId: string | null;
  projectName: string | null;
  index: number;
  total: number;
  prefixHash: string;
  appliedEntryId: string | null;
  redoEntryId: string | null;
}

export interface AuditOperationSummary {
  id: string;
  sortKey: string;
  runtimeId: string;
  source: AuditSource;
  status: AuditStatus;
  toolName: string;
  title: string;
  startedAt: number;
  finishedAt: number | null;
  durationMs: number | null;
  readOnly: boolean;
  projectId: string | null;
  projectName: string | null;
  argumentsSummary: string;
  resultSummary: string;
  errorSummary: string;
  before: AuditUndoPoint;
  after: AuditUndoPoint;
  undoEntryCount: number;
  undoDelta: number;
  reversible: boolean;
  searchText: string;
}

export interface AuditUndoEntryDetail {
  id: string;
  action: string;
  type: string;
  time: number;
  ownerSource: AuditSource | 'unknown';
}

export interface AuditOperationDetails {
  id: string;
  argumentsText: string;
  resultText: string;
  errorText: string;
  undoEntries: AuditUndoEntryDetail[];
}

export interface AuditQuery {
  page: number;
  pageSize: number;
  search?: string;
  source?: AuditSource | 'all';
  status?: AuditStatus | 'all';
  projectId?: string | 'all';
  toolName?: string | 'all';
}

export interface AuditPage {
  items: AuditOperationSummary[];
  page: number;
  pageSize: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction failed'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
  });
}

async function migrateLegacyAuditDatabase(target: IDBDatabase): Promise<void> {
  if (
    typeof indexedDB.databases !== 'function' ||
    !(await indexedDB.databases()).some(
      database => database.name === LEGACY_AUDIT_DATABASE_NAME,
    )
  ) {
    return;
  }

  const legacy = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(LEGACY_AUDIT_DATABASE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        request.error ?? new Error('Unable to open the legacy audit database'),
      );
  });

  try {
    if (
      !legacy.objectStoreNames.contains(OPERATIONS_STORE) ||
      !legacy.objectStoreNames.contains(DETAILS_STORE)
    ) {
      return;
    }

    const readTransaction = legacy.transaction(
      [OPERATIONS_STORE, DETAILS_STORE],
      'readonly',
    );
    const readDone = transactionDone(readTransaction);
    const [summaries, details] = await Promise.all([
      requestResult(
        readTransaction.objectStore(OPERATIONS_STORE).getAll() as IDBRequest<
          AuditOperationSummary[]
        >,
      ),
      requestResult(
        readTransaction.objectStore(DETAILS_STORE).getAll() as IDBRequest<
          AuditOperationDetails[]
        >,
      ),
    ]);
    await readDone;

    const writeTransaction = target.transaction(
      [OPERATIONS_STORE, DETAILS_STORE],
      'readwrite',
    );
    summaries.forEach(summary =>
      writeTransaction.objectStore(OPERATIONS_STORE).put(summary),
    );
    details.forEach(detail =>
      writeTransaction.objectStore(DETAILS_STORE).put(detail),
    );
    await transactionDone(writeTransaction);
  } finally {
    legacy.close();
  }

  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(LEGACY_AUDIT_DATABASE_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () =>
      reject(
        request.error ??
          new Error('Unable to remove the migrated audit database'),
      );
    request.onblocked = () =>
      reject(new Error('Removing the migrated audit database was blocked'));
  });
}

function matchesAuditQuery(
  item: AuditOperationSummary,
  query: AuditQuery,
): boolean {
  if (query.source && query.source !== 'all' && item.source !== query.source)
    return false;
  if (query.status && query.status !== 'all' && item.status !== query.status)
    return false;
  if (
    query.projectId &&
    query.projectId !== 'all' &&
    item.projectId !== query.projectId
  )
    return false;
  if (
    query.toolName &&
    query.toolName !== 'all' &&
    item.toolName !== query.toolName
  )
    return false;
  const search = query.search?.trim().toLocaleLowerCase();
  return !search || item.searchText.includes(search);
}

export class AuditStore {
  private databasePromise: Promise<IDBDatabase> | null = null;
  private database: IDBDatabase | null = null;
  private memorySummaries = new Map<string, AuditOperationSummary>();
  private memoryDetails = new Map<string, AuditOperationDetails>();
  private persistent = typeof indexedDB !== 'undefined';

  constructor(
    private readonly onStorageChange?: (
      persistent: boolean,
      message?: string,
    ) => void,
  ) {}

  isPersistent(): boolean {
    return this.persistent;
  }

  async ready(): Promise<void> {
    if (!this.persistent)
      throw new Error(
        'IndexedDB is unavailable; audit history is session-only.',
      );
    await this.openDatabase();
  }

  private useSessionStorage(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    const changed = this.persistent;
    this.persistent = false;
    this.database?.close();
    this.database = null;
    this.databasePromise = null;
    if (changed) this.onStorageChange?.(false, message);
  }

  private pruneMemory(maximum: number): void {
    const removeCount = this.memorySummaries.size - maximum;
    if (removeCount <= 0) return;
    const oldest = Array.from(this.memorySummaries.values())
      .sort((left, right) => left.sortKey.localeCompare(right.sortKey))
      .slice(0, removeCount);
    for (const item of oldest) {
      this.memorySummaries.delete(item.id);
      this.memoryDetails.delete(item.id);
    }
  }

  private openDatabase(): Promise<IDBDatabase> {
    if (this.database) return Promise.resolve(this.database);
    if (this.databasePromise) return this.databasePromise;
    if (typeof indexedDB === 'undefined') {
      this.persistent = false;
      return Promise.reject(new Error('IndexedDB is unavailable'));
    }

    this.databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(OPERATIONS_STORE)) {
          const operations = database.createObjectStore(OPERATIONS_STORE, {
            keyPath: 'id',
          });
          operations.createIndex('sortKey', 'sortKey', {unique: true});
          operations.createIndex('projectId', 'projectId', {unique: false});
          operations.createIndex('source', 'source', {unique: false});
          operations.createIndex('status', 'status', {unique: false});
          operations.createIndex('toolName', 'toolName', {unique: false});
        }
        if (!database.objectStoreNames.contains(DETAILS_STORE)) {
          database.createObjectStore(DETAILS_STORE, {keyPath: 'id'});
        }
      };
      request.onsuccess = () => {
        if (!this.persistent) {
          request.result.close();
          return;
        }
        const database = request.result;
        database.onversionchange = () => {
          this.database?.close();
          this.database = null;
          this.databasePromise = null;
        };
        void migrateLegacyAuditDatabase(database)
          .catch(error => {
            console.warn(
              '[Blockbench MCP] Could not migrate legacy audit history:',
              error,
            );
          })
          .finally(() => {
            this.database = database;
            resolve(database);
          });
      };
      request.onerror = () => {
        const error =
          request.error ?? new Error('Unable to open the audit database');
        this.useSessionStorage(error);
        reject(error);
      };
      request.onblocked = () => {
        const error = new Error('The audit database upgrade is blocked');
        this.useSessionStorage(error);
        reject(error);
      };
    });
    return this.databasePromise;
  }

  async put(
    summary: AuditOperationSummary,
    details: AuditOperationDetails,
  ): Promise<void> {
    this.memorySummaries.set(summary.id, summary);
    this.memoryDetails.set(details.id, details);
    if (!this.persistent) return;
    try {
      const database = await this.openDatabase();
      const transaction = database.transaction(
        [OPERATIONS_STORE, DETAILS_STORE],
        'readwrite',
      );
      transaction.objectStore(OPERATIONS_STORE).put(summary);
      transaction.objectStore(DETAILS_STORE).put(details);
      await transactionDone(transaction);
    } catch (error) {
      this.useSessionStorage(error);
    }
  }

  async getSummary(id: string): Promise<AuditOperationSummary | undefined> {
    const memory = this.memorySummaries.get(id);
    if (memory) return memory;
    if (!this.persistent) return undefined;
    try {
      const database = await this.openDatabase();
      const transaction = database.transaction(OPERATIONS_STORE, 'readonly');
      const value = await requestResult(
        transaction.objectStore(OPERATIONS_STORE).get(id) as IDBRequest<
          AuditOperationSummary | undefined
        >,
      );
      if (value) this.memorySummaries.set(value.id, value);
      return value;
    } catch (error) {
      this.useSessionStorage(error);
      return undefined;
    }
  }

  async getDetails(id: string): Promise<AuditOperationDetails | undefined> {
    const memory = this.memoryDetails.get(id);
    if (memory) return memory;
    if (!this.persistent) return undefined;
    try {
      const database = await this.openDatabase();
      const transaction = database.transaction(DETAILS_STORE, 'readonly');
      const value = await requestResult(
        transaction.objectStore(DETAILS_STORE).get(id) as IDBRequest<
          AuditOperationDetails | undefined
        >,
      );
      if (value) this.memoryDetails.set(value.id, value);
      return value;
    } catch (error) {
      this.useSessionStorage(error);
      return undefined;
    }
  }

  private queryMemory(
    query: AuditQuery,
    page: number,
    pageSize: number,
    offset: number,
  ): AuditPage {
    const matching = Array.from(this.memorySummaries.values())
      .filter(item => matchesAuditQuery(item, query))
      .sort((left, right) => right.sortKey.localeCompare(left.sortKey));
    return {
      items: matching.slice(offset, offset + pageSize),
      page,
      pageSize,
      hasPrevious: page > 0,
      hasNext: matching.length > offset + pageSize,
    };
  }

  async query(query: AuditQuery): Promise<AuditPage> {
    const page = Math.max(0, Math.floor(query.page || 0));
    const pageSize = Math.max(
      1,
      Math.min(100, Math.floor(query.pageSize || 25)),
    );
    const offset = page * pageSize;
    if (!this.persistent)
      return this.queryMemory(query, page, pageSize, offset);
    try {
      const database = await this.openDatabase();
      const transaction = database.transaction(OPERATIONS_STORE, 'readonly');
      const index = transaction.objectStore(OPERATIONS_STORE).index('sortKey');
      const request = index.openCursor(null, 'prev');
      const items = await new Promise<AuditOperationSummary[]>(
        (resolve, reject) => {
          const matches: AuditOperationSummary[] = [];
          let skipped = 0;
          request.onerror = () =>
            reject(request.error ?? new Error('Unable to read audit history'));
          request.onsuccess = () => {
            const cursor = request.result;
            if (!cursor || matches.length >= pageSize + 1) {
              resolve(matches);
              return;
            }
            const item = cursor.value as AuditOperationSummary;
            if (matchesAuditQuery(item, query)) {
              if (skipped < offset) skipped += 1;
              else matches.push(item);
            }
            cursor.continue();
          };
        },
      );
      items.forEach(item => this.memorySummaries.set(item.id, item));
      return {
        items: items.slice(0, pageSize),
        page,
        pageSize,
        hasPrevious: page > 0,
        hasNext: items.length > pageSize,
      };
    } catch (error) {
      this.useSessionStorage(error);
      return this.queryMemory(query, page, pageSize, offset);
    }
  }

  async clear(): Promise<void> {
    this.memorySummaries.clear();
    this.memoryDetails.clear();
    if (!this.persistent) return;
    try {
      const database = await this.openDatabase();
      const transaction = database.transaction(
        [OPERATIONS_STORE, DETAILS_STORE],
        'readwrite',
      );
      transaction.objectStore(OPERATIONS_STORE).clear();
      transaction.objectStore(DETAILS_STORE).clear();
      await transactionDone(transaction);
    } catch (error) {
      this.useSessionStorage(error);
    }
  }

  async prune(maximum = DEFAULT_AUDIT_RETENTION): Promise<void> {
    this.pruneMemory(maximum);
    if (!this.persistent) return;
    try {
      const database = await this.openDatabase();
      const countTransaction = database.transaction(
        OPERATIONS_STORE,
        'readonly',
      );
      const count = await requestResult(
        countTransaction.objectStore(OPERATIONS_STORE).count(),
      );
      const removeCount = count - maximum;
      if (removeCount <= 0) return;

      const transaction = database.transaction(
        [OPERATIONS_STORE, DETAILS_STORE],
        'readwrite',
      );
      const operations = transaction.objectStore(OPERATIONS_STORE);
      const details = transaction.objectStore(DETAILS_STORE);
      const request = operations.index('sortKey').openCursor(null, 'next');
      await new Promise<void>((resolve, reject) => {
        let removed = 0;
        request.onerror = () =>
          reject(request.error ?? new Error('Unable to prune audit history'));
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor || removed >= removeCount) {
            resolve();
            return;
          }
          const item = cursor.value as AuditOperationSummary;
          this.memorySummaries.delete(item.id);
          this.memoryDetails.delete(item.id);
          cursor.delete();
          details.delete(item.id);
          removed += 1;
          cursor.continue();
        };
      });
      await transactionDone(transaction);
    } catch (error) {
      this.useSessionStorage(error);
    }
  }

  close(): void {
    this.database?.close();
    this.database = null;
    this.databasePromise = null;
  }
}
