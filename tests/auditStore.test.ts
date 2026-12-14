import {describe, expect, test} from 'bun:test';
import {
  AuditStore,
  type AuditOperationDetails,
  type AuditOperationSummary,
} from '@/lib/auditStore';

function summary(
  id: string,
  order: number,
  source: 'mcp' | 'user',
): AuditOperationSummary {
  const point = {
    runtimeId: 'runtime',
    projectId: null,
    projectName: null,
    index: 0,
    total: 0,
    prefixHash: '',
    appliedEntryId: null,
    redoEntryId: null,
  };
  return {
    id,
    sortKey: `${order.toString().padStart(3, '0')}:${id}`,
    runtimeId: 'runtime',
    source,
    status: 'success',
    toolName: `tool_${id}`,
    title: `Operation ${id}`,
    startedAt: order,
    finishedAt: order,
    durationMs: 0,
    readOnly: true,
    projectId: null,
    projectName: null,
    argumentsSummary: '{}',
    resultSummary: 'ok',
    errorSummary: '',
    before: point,
    after: point,
    undoEntryCount: 0,
    undoDelta: 0,
    reversible: false,
    searchText: `tool_${id} operation ${id} ${source} success`,
  };
}

function details(id: string): AuditOperationDetails {
  return {
    id,
    argumentsText: '{}',
    resultText: 'ok',
    errorText: '',
    undoEntries: [],
  };
}

describe('audit session storage', () => {
  test('filters and paginates session records, then retains the newest records', async () => {
    const store = new AuditStore();
    expect(store.isPersistent()).toBe(false);
    await expect(store.ready()).rejects.toThrow('IndexedDB is unavailable');

    for (const [order, id, source] of [
      [1, 'old-mcp', 'mcp'],
      [2, 'user', 'user'],
      [3, 'middle-mcp', 'mcp'],
      [4, 'new-mcp', 'mcp'],
    ] as const) {
      await store.put(summary(id, order, source), details(id));
    }

    const firstPage = await store.query({page: 0, pageSize: 1, source: 'mcp'});
    expect(firstPage.items.map(({id}) => id)).toEqual(['new-mcp']);
    expect(firstPage.hasNext).toBe(true);
    const secondPage = await store.query({page: 1, pageSize: 1, source: 'mcp'});
    expect(secondPage.items.map(({id}) => id)).toEqual(['middle-mcp']);
    expect(secondPage.hasPrevious).toBe(true);
    const limitedPage = await store.query({page: -2.4, pageSize: 1000});
    expect(limitedPage.page).toBe(0);
    expect(limitedPage.pageSize).toBe(100);
    expect(limitedPage.hasPrevious).toBe(false);

    await store.prune(3);
    expect(await store.getDetails('old-mcp')).toBeUndefined();
    expect(
      (await store.query({page: 0, pageSize: 10})).items.map(({id}) => id),
    ).toEqual(['new-mcp', 'middle-mcp', 'user']);
    store.close();
  });
});
