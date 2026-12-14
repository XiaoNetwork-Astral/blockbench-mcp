import {afterEach, describe, expect, test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {translations} from '@/ui/i18n';
import {createHostMocks} from './helpers/host';
import {
  auditPanelSetup,
  auditPanelTeardown,
  buildAuditTimelineStates,
  buildAuditRawData,
  hasRecoverableAuditPanelSlack,
  showAuditPanel,
} from '@/ui/auditPanel';
import type {
  AuditOperationDetails,
  AuditOperationSummary,
  AuditUndoPoint,
} from '@/lib/audit';

const {setGlobal, restore} = createHostMocks();

afterEach(restore);

describe('operations panel project guard', () => {
  test('asks the user to open a project before showing project history', () => {
    const messages: Array<Record<string, unknown>> = [];
    setGlobal('Project', null);
    setGlobal('tl', (key: string) => key);
    setGlobal('Blockbench', {
      showMessageBox(options: Record<string, unknown>) {
        messages.push(options);
      },
    });

    showAuditPanel();

    expect(messages).toHaveLength(1);
    expect(messages[0].title).toBe('mcp.audit.open_project_title');
    expect(messages[0].message).toBe('mcp.audit.open_project_message');
  });
});

describe('operations panel presentation', () => {
  test('keeps raw JSON out of list rows and removes the standalone MCP panel', () => {
    const template = readFileSync(
      new URL('../ui/auditPanel.html', import.meta.url),
      'utf8',
    );
    const styles = readFileSync(
      new URL('../ui/auditPanel.css', import.meta.url),
      'utf8',
    );
    const uiSetup = readFileSync(
      new URL('../ui/index.ts', import.meta.url),
      'utf8',
    );

    expect(template).not.toContain('blockbench-audit-inline-summary');
    expect(template).not.toContain('blockbench-audit-error-summary');
    expect(template).not.toContain('item.errorSummary');
    expect(template).not.toContain('mcp.audit.saved_locally');
    expect(template).not.toContain('filters.source');
    expect(template).not.toContain('filters.status');
    expect(template).toContain('blockbench-audit-filter-select');
    expect(template).toContain('blockbench-audit-entry-actions');
    expect(template).toContain('v-else-if="items.length === 0"');
    expect(template).toContain('inbox');
    expect(template).toContain('mcp.audit.show_raw_data');
    expect(template).toContain('blockbench-audit-page-controls');
    expect(template).toContain('blockbench-audit-page-size');
    expect(template.indexOf('mcp.audit.restore_before')).toBeLessThan(
      template.indexOf('mcp.audit.restore_after'),
    );
    expect(template.indexOf('mcp.audit.restore_after')).toBeLessThan(
      template.indexOf('mcp.audit.show_raw_data'),
    );
    expect(template.match(/:disabled="!canRestore\(item\)"/g)).toHaveLength(2);
    expect(styles).toContain('#panel_blockbench_mcp_audit_panel');
    expect(styles).toContain('justify-content: center !important');
    expect(styles).toContain(
      'grid-template-columns: 32px minmax(56px, auto) 32px',
    );
    expect(styles).toContain('grid-template-columns: 42px minmax(0, 1fr)');
    expect(styles).toContain(
      '.blockbench-audit-filter-select:has(select:open) > i',
    );
    expect(styles).toContain('color: var(--color-text) !important');
    expect(styles).toContain(
      '.panel_handle[panel_id="blockbench_mcp_audit_panel"] > span',
    );
    expect(styles).toContain('white-space: nowrap');
    expect(styles).toContain('display: flex !important');
    expect(styles).toContain('flex: 1 1 0 !important');
    expect(styles).toContain('opacity: 1 !important');
    expect(template).not.toContain('storagePersistent');
    const labels = Object.values(translations)
      .flatMap(strings => Object.values(strings))
      .join('\n');
    expect(labels).not.toContain('No live native Undo state');
    expect(labels).not.toContain('Sanitized result');
    expect(labels).not.toContain('Codex');
    expect(translations.en['mcp.audit.current_model_named']).toBe(
      '%0 (Current model)',
    );
    expect(translations.en['mcp.audit.restore_before']).toBe('Undo to here');
    expect(translations.en['mcp.audit.restore_after']).toBe('Redo to here');
    expect(
      template.match(
        /<span>\{\{tl\('mcp\.audit\.restore_(before|after)'\)\}\}<\/span>/g,
      ),
    ).toHaveLength(2);
    expect(styles).toContain(
      '-webkit-text-fill-color: var(--color-text) !important',
    );
    expect(styles).toContain('button:not(:disabled):focus');
    expect(template).toContain("'timeline-' + timelineState(item)");
    expect(styles).toContain(
      '.blockbench-audit-entry.timeline-undone .blockbench-audit-status-dot',
    );
    expect(styles).toContain(
      '.blockbench-audit-entry.timeline-current .blockbench-audit-status-dot',
    );
    expect(styles).toContain(
      '.blockbench-audit-entry.timeline-applied .blockbench-audit-status-dot',
    );
    expect(styles).toContain('background-color 180ms ease');
    expect(styles).toContain('@media (prefers-reduced-motion: reduce)');
    expect(uiSetup).not.toContain('mcp_panel');
    expect(uiSetup).not.toContain('new Panel');
  });

  test('mounts a resizable history panel and detaches its observers on teardown', async () => {
    let options: Record<string, unknown> = {};
    let moved!: () => void;
    let listenerRemoved = false;
    let observers = 0;
    const position: {fixed_height?: boolean} = {};
    class Observer {
      observe() {
        observers++;
      }
      disconnect() {
        observers--;
      }
    }
    class TestPanel {
      container = {parentElement: {children: [], clientHeight: 500}};
      fixed_height = true;
      constructor(_id: string, config: Record<string, unknown>) {
        options = config;
      }
      isInSidebar() {
        return true;
      }
      on(event: string, callback: () => void) {
        expect(event).toBe('moved_to');
        moved = callback;
        return {
          delete() {
            listenerRemoved = true;
          },
        };
      }
      customizePosition(value: object) {
        Object.assign(position, value);
      }
      update() {}
      delete() {}
    }
    setGlobal('Blockbench', {
      addCSS() {
        return {delete() {}};
      },
    });
    setGlobal('tl', (key: string) => translations.en[key]);
    setGlobal('Panel', TestPanel);
    setGlobal('MenuBar', {menus: {tools: {addAction() {}}}});
    setGlobal(
      'Action',
      class {
        delete() {}
      },
    );
    setGlobal('ResizeObserver', Observer);
    setGlobal('MutationObserver', Observer);
    try {
      auditPanelSetup({});
      expect(options).toMatchObject({
        name: 'MCP Operation History',
        growable: true,
        resizable: true,
      });
      expect(observers).toBe(2);
      moved();
      expect(observers).toBe(2);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(position.fixed_height).toBe(false);
    } finally {
      auditPanelTeardown();
    }
    expect(listenerRemoved).toBe(true);
    expect(observers).toBe(0);
  });

  test('releases a constrained docked height only when sidebar space is unused', () => {
    expect(hasRecoverableAuditPanelSlack(900, [260, 180], true)).toBe(true);
    expect(hasRecoverableAuditPanelSlack(440, [260, 180], true)).toBe(false);
    expect(hasRecoverableAuditPanelSlack(900, [260, 180], false)).toBe(false);
  });

  test('colors non-reversible records as part of the Undo timeline', () => {
    const item = (id: string, afterIndex: number) =>
      ({
        id,
        projectId: 'project',
        after: {index: afterIndex},
      }) as unknown as AuditOperationSummary;

    const states = buildAuditTimelineStates(
      [
        item('new-query', 4),
        item('undone-edit', 3),
        item('current-query', 2),
        item('older-edit', 1),
      ],
      'project',
      2,
    );

    expect(states).toEqual({
      'new-query': 'undone',
      'undone-edit': 'undone',
      'current-query': 'current',
      'older-edit': 'applied',
    });

    const chronologicalStates = buildAuditTimelineStates(
      [
        item('new-query', 3),
        item('target-edit', 3),
        item('older-query', 2),
        item('older-edit', 2),
      ],
      'project',
      2,
      {id: 'target-edit', phase: 'before'},
    );

    expect(chronologicalStates).toEqual({
      'new-query': 'undone',
      'target-edit': 'undone',
      'older-query': 'current',
      'older-edit': 'applied',
    });

    const redoneStates = buildAuditTimelineStates(
      [
        item('new-query', 3),
        item('target-edit', 3),
        item('older-query', 2),
        item('older-edit', 2),
      ],
      'project',
      3,
      {id: 'target-edit', phase: 'after'},
    );

    expect(redoneStates).toEqual({
      'new-query': 'undone',
      'target-edit': 'current',
      'older-query': 'applied',
      'older-edit': 'applied',
    });
  });

  test('builds readable JSON data from the stored sanitized payloads', () => {
    const before: AuditUndoPoint = {
      runtimeId: 'runtime',
      projectId: 'project',
      projectName: 'Model',
      index: 2,
      total: 3,
      prefixHash: 'before-hash',
      appliedEntryId: 'entry-2',
      redoEntryId: 'entry-3',
    };
    const after: AuditUndoPoint = {
      ...before,
      index: 3,
      prefixHash: 'after-hash',
      appliedEntryId: 'entry-3',
      redoEntryId: null,
    };
    const item: AuditOperationSummary = {
      id: 'operation',
      sortKey: 'sort',
      runtimeId: 'runtime',
      source: 'mcp',
      status: 'success',
      toolName: 'create_texture',
      title: 'Create Texture',
      startedAt: Date.parse('2026-08-21T10:00:00.000Z'),
      finishedAt: Date.parse('2026-08-21T10:00:00.025Z'),
      durationMs: 25,
      readOnly: false,
      projectId: 'project',
      projectName: 'Model',
      argumentsSummary: '{}',
      resultSummary: '{}',
      errorSummary: '',
      before,
      after,
      undoEntryCount: 1,
      undoDelta: 1,
      reversible: true,
      searchText: 'create texture',
    };
    const details: AuditOperationDetails = {
      id: 'operation',
      argumentsText: '{"name":"[redacted]"}',
      resultText: '{"ok":true}',
      errorText: '',
      undoEntries: [
        {
          id: 'entry-3',
          action: 'Create texture',
          type: 'edit',
          time: 1,
          ownerSource: 'mcp',
        },
      ],
    };

    const raw = buildAuditRawData(item, details) as {
      sanitized: {arguments: unknown; result: unknown; error: unknown};
      undo: {changedEntryCount: number};
    };

    expect(raw.sanitized.arguments).toEqual({name: '[redacted]'});
    expect(raw.sanitized.result).toEqual({ok: true});
    expect(raw.sanitized.error).toBeNull();
    expect(raw.undo.changedEntryCount).toBe(1);
  });
});
