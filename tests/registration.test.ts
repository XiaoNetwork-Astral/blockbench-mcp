import {afterEach, beforeAll, describe, expect, spyOn, test} from 'bun:test';
import {Client, InMemoryTransport} from '@modelcontextprotocol/client';
import {McpServer} from '@modelcontextprotocol/server';
import {auditManager} from '@/lib/audit';
import {
  createResource,
  createTool,
  registerResourcesOnServer,
  registerToolsOnServer,
} from '@/lib/factories';
import {tools} from '@/server/tools';
import {registerPromptsOnServer} from '@/server/prompts';
import {installGlobals} from './helpers/host';

const connections: Array<{client: Client; server: McpServer}> = [];

beforeAll(async () => {
  const restore = installGlobals({Plugins: {installed: []}});
  try {
    await import('@/server/resources');
  } finally {
    restore();
  }
});

afterEach(async () => {
  for (const {client, server} of connections.splice(0)) {
    await client.close();
    await server.close();
  }
});

async function connectCatalog() {
  const server = new McpServer({name: 'registration-test', version: '1'});
  registerToolsOnServer(server);
  registerResourcesOnServer(server);
  registerPromptsOnServer(server, false);
  const client = new Client({name: 'registration-client', version: '1'});
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  connections.push({client, server});
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  return client;
}

describe('definition registration', () => {
  test('rejects duplicate names for every definition kind', () => {
    expect(() => createTool(tools.inspect_capabilities)).toThrow(
      'Tool with name "inspect_capabilities" already exists.',
    );
    expect(() =>
      createResource('projects', {
        uriTemplate: 'projects://{id}',
        description: 'Duplicate',
        async readCallback(uri) {
          return {contents: [{uri: uri.href, text: ''}]};
        },
      }),
    ).toThrow('Resource with name "projects" already exists.');
    const server = new McpServer({name: 'duplicate-test', version: '1'});
    registerPromptsOnServer(server, false);
    expect(() => registerPromptsOnServer(server, false)).toThrow();
  });

  test('capabilities read project-dependent flags only for the active format', async () => {
    let active = false;
    const format = {
      id: 'model',
      name: 'Model',
      meshes: true,
      get integer_size() {
        if (!active) throw new Error('No project template');
        return false;
      },
    };
    const restore = installGlobals({
      Formats: {model: format},
      ModelFormat: {
        properties: {
          meshes: {type: 'boolean'},
          integer_size: {type: 'boolean'},
        },
      },
      Format: format,
      Project: 0,
      Blockbench: {version: 'test'},
      Modes: {options: {}},
    });
    const inspect = async () =>
      JSON.parse(
        (await tools.inspect_capabilities.execute(
          {},
          {project: null},
        )) as string,
      );
    try {
      const start = await inspect();
      expect(start.current_format).toBeNull();
      expect(start.formats[0].features).toEqual({meshes: true});
      expect(start.formats[0].requires_active_project).toEqual([
        'integer_size',
      ]);
      const close = installGlobals({Project: {format}});
      try {
        active = true;
        const visible = await inspect();
        expect(visible.current_format).toBe('model');
        expect(visible.formats[0].features).toEqual({
          meshes: true,
          integer_size: false,
        });
      } finally {
        close();
      }
    } finally {
      restore();
    }
  });

  test('listed texture names cannot redirect reads to a different numeric texture ID', async () => {
    const project = {
      uuid: 'sample',
      selected: true,
      textures: [
        {uuid: 'a', name: '1', id: '0'},
        {uuid: 'b', name: 'skin', id: '1'},
      ],
    };
    const restore = installGlobals({
      Project: project,
      ModelProject: {all: [project]},
      Validator: {warnings: [], errors: [], checks: []},
    });
    try {
      const client = await connectCatalog();
      const {resources} = await client.listResources();
      const textures = resources.filter(r => r.uri.startsWith('textures://'));
      expect(textures).toHaveLength(2);
      for (const [uri, uuid] of [
        [textures[0].uri, 'a'],
        [textures[1].uri, 'b'],
        ['textures://sample/1', 'b'],
      ]) {
        const {contents} = await client.readResource({uri});
        expect(JSON.parse((contents[0] as {text: string}).text).uuid).toBe(
          uuid,
        );
      }
    } finally {
      restore();
    }
  });

  test('validator resources keep their severity and link matching animations', async () => {
    const restore = installGlobals({
      Validator: {
        errors: [{message: 'Missing key in "walk"', buttons: [{name: 'Show'}]}],
        warnings: [{message: 'No default texture'}],
      },
      Animator: {animations: [{uuid: 'a', name: 'walk'}]},
    });
    try {
      const client = await connectCatalog();
      const read = async (kind: string) => {
        const result = await client.readResource({uri: `validator://${kind}`});
        const content = result.contents[0];
        if (!('text' in content)) throw new Error('Expected a JSON resource.');
        return JSON.parse(content.text);
      };
      const errors = await read('errors');
      expect(errors.count).toBe(1);
      expect(errors.errors[0].severity).toBe('error');
      expect(errors.byElementType.animation[0].elementRefs).toEqual([
        {type: 'animation', name: 'walk', uuid: 'a'},
      ]);
      expect(errors.unlinkedErrors).toEqual([]);
      const warnings = await read('warnings');
      expect(warnings.warnings[0].severity).toBe('warning');
      expect(warnings.unlinkedWarnings).toEqual(warnings.warnings);
    } finally {
      restore();
    }
  });

  test('registers the same ordered catalog and serves requests on two independent servers', async () => {
    const restoreGlobals = installGlobals({
      Formats: {},
      Modes: {options: {}},
      Blockbench: {version: 'test'},
    });
    const begin = spyOn(auditManager, 'beginMcpOperation').mockReturnValue(
      {} as ReturnType<typeof auditManager.beginMcpOperation>,
    );
    const finish = spyOn(auditManager, 'finishMcpOperation').mockImplementation(
      () => {},
    );
    try {
      for (let index = 0; index < 2; index++) {
        const client = await connectCatalog();
        expect((await client.listTools()).tools.map(({name}) => name)).toEqual(
          Object.keys(tools),
        );
        const result = await client.callTool({
          name: 'inspect_capabilities',
          arguments: {},
        });
        expect(result.isError).not.toBe(true);
        expect(JSON.stringify(result.content)).toContain('test');
        expect(
          (await client.listResourceTemplates()).resourceTemplates.map(
            ({name}) => name,
          ),
        ).toContain('projects');
        expect(
          (
            await client.getPrompt({
              name: 'model_creation_strategy',
              arguments: {},
            })
          ).messages,
        ).not.toHaveLength(0);
      }
    } finally {
      begin.mockRestore();
      finish.mockRestore();
      restoreGlobals();
    }
  });
});
