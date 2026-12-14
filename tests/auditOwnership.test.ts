import {afterEach, beforeEach, expect, test} from 'bun:test';
import {Client, InMemoryTransport} from '@modelcontextprotocol/client';
import {McpServer} from '@modelcontextprotocol/server';
import {z} from 'zod';
import {auditManager, AuditConfirmationRequiredError} from '@/lib/audit';
import {defineTool, registerToolOnServer} from '@/lib/factories';
import {installGlobals} from './helpers/host';

let restore: () => void;
const handlers = new Map<string, () => void>();
const undo = {
  history: [] as {type: string; time: number; action: string}[],
  index: 0,
};

beforeEach(async () => {
  const project = {uuid: 'owner-test', name: 'Model', selected: true, undo};
  undo.history.length = 0;
  undo.index = 0;
  restore = installGlobals({
    Project: project,
    ModelProject: {all: [project]},
    Undo: undo,
    Blockbench: {
      on: (event: string, listener: () => void) =>
        handlers.set(event, listener),
      removeListener: (event: string) => handlers.delete(event),
    },
    localStorage: undefined,
  });
  auditManager.setup();
  await auditManager.clearHistory();
});

afterEach(async () => {
  await auditManager.clearHistory();
  auditManager.teardown();
  restore();
});

function addEntry(action: string) {
  undo.history.push({action, type: 'edit', time: Date.now()});
  undo.index++;
  handlers.get('finished_edit')!();
}

test('a failed load cannot take ownership of edits made by the user while waiting', async () => {
  const handle = auditManager.beginMcpOperation({
    toolName: 'load',
    title: 'Load',
    args: {},
    readOnly: false,
  });
  await Promise.resolve();
  addEntry('User drag');
  auditManager.finishMcpOperation(handle, undefined, new Error('load failed'));
  await new Promise(resolve => setTimeout(resolve, 0));
  const page = await auditManager.queryPage({page: 0, pageSize: 10});
  expect(page.items[0]).toMatchObject({
    id: handle.id,
    undoEntryCount: 0,
    undoDelta: 0,
    reversible: false,
  });
  expect(
    (await auditManager.planTravel(handle.id, 'before')).unsafeActions,
  ).toEqual(['User drag']);
});

test('the SDK records each synchronous edit but asks before crossing a manual change', async () => {
  const server = new McpServer({name: 'audit-test', version: '1'});
  registerToolOnServer(
    server,
    defineTool({
      name: 'delayed_edit',
      description: 'Edit on both sides of a file read',
      status: 'stable',
      parameters: z.object({}),
      async execute(_args, context) {
        addEntry('Before read');
        await Promise.resolve();
        addEntry('Manual edit during read');
        auditManager.recordEdits(context.audit, () => addEntry('After read'));
        return 'done';
      },
    }),
  );
  const client = new Client({name: 'test-client', version: '1'});
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([client.connect(a), server.connect(b)]);
    const response = await client.callTool({
      name: 'delayed_edit',
      arguments: {},
    });
    expect(response.isError).not.toBe(true);
    await new Promise(resolve => setTimeout(resolve, 0));
    const {
      items: [summary],
    } = await auditManager.queryPage({page: 0, pageSize: 10});
    expect(summary).toMatchObject({
      undoEntryCount: 2,
      undoDelta: 2,
      reversible: true,
    });
    const details = await auditManager.getDetails(summary.id);
    expect(details?.undoEntries.map(e => [e.action, e.ownerSource])).toEqual([
      ['Before read', 'mcp'],
      ['After read', 'mcp'],
    ]);
    const plan = await auditManager.planTravel(summary.id, 'before');
    expect(plan.unsafeActions).toEqual(['Manual edit during read']);
    await expect(
      auditManager.applyTravel(summary.id, 'before'),
    ).rejects.toBeInstanceOf(AuditConfirmationRequiredError);
    expect(undo.index).toBe(3);
  } finally {
    await client.close();
    await server.close();
  }
});
