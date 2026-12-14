import {afterAll, afterEach, describe, expect, spyOn, test} from 'bun:test';
import {importTools, loadBedrockGeometryDocument} from '@/server/tools/import';
import {setProjectReadOnly} from '@/src/features/readOnly/service';
import * as render from '@/src/blockbench/render';
import {createHostMocks} from './helpers/host';

const {setGlobal, restore} = createHostMocks();
afterEach(restore);

const screenshot = spyOn(render, 'captureScreenshot').mockResolvedValue({
  content: [{type: 'image', data: '', mimeType: 'image/png'}],
} as Awaited<ReturnType<typeof render.captureScreenshot>>);

afterAll(() => screenshot.mockRestore());

function beginLocalImport(start: ModelProject | null) {
  let finishRead!: (files: Array<{content: string}>) => void;
  const calls: string[] = [];
  const read = (
    _paths: string[],
    _options: unknown,
    callback: typeof finishRead,
  ) => {
    finishRead = callback;
    return true;
  };
  const codec = {
    load() {
      calls.push('load');
    },
    parse() {
      calls.push('parse');
    },
  };
  setGlobal('window', {setTimeout, clearTimeout});
  setGlobal('Blockbench', {read, Project: start});
  setGlobal('ModelProject', {all: start ? [start] : []});
  setGlobal('Project', start ?? 0);
  setGlobal('Format', {id: 'bedrock'});
  setGlobal('Codecs', {bedrock: codec});
  const execution = importTools[0].execute(
    {geojson: 'D:\\models\\main.json'},
    {project: start},
  );
  return {
    execution,
    calls,
    finishRead(current: ModelProject | null) {
      const globals = globalThis as unknown as {
        Blockbench: {Project?: ModelProject | null};
        ModelProject: {all?: ModelProject[]};
      };
      if (start) start.selected = false;
      if (current) current.selected = true;
      Object.assign(globals.Blockbench, {Project: current});
      Object.assign(globals.ModelProject, {all: current ? [current] : []});
      setGlobal('Project', current ?? 0);
      finishRead([{content: '{"minecraft:geometry":[]}'}]);
    },
  };
}

describe('Bedrock geometry import project setup', () => {
  test('rejects a local import when the visible tab changes from A to B', async () => {
    const a = {uuid: 'A', name: 'A', selected: true} as ModelProject;
    const b = {uuid: 'B', name: 'B', selected: true} as ModelProject;
    const {execution, calls, finishRead} = beginLocalImport(a);
    finishRead(b);
    await expect(execution).rejects.toThrow(/visible.*changed|tab.*changed/i);
    expect(calls).toEqual([]);
  });

  test('rejects a local import when its starting project is closed', async () => {
    const a = {uuid: 'A', name: 'A', selected: true} as ModelProject;
    const {execution, calls, finishRead} = beginLocalImport(a);
    finishRead(null);
    await expect(execution).rejects.toThrow(/visible.*changed|tab.*changed/i);
    expect(calls).toEqual([]);
  });

  test('rejects a local import when a project appears after starting on the start screen', async () => {
    const b = {uuid: 'B', name: 'B', selected: true} as ModelProject;
    const {execution, calls, finishRead} = beginLocalImport(null);
    finishRead(b);
    await expect(execution).rejects.toThrow(/visible.*changed|tab.*changed/i);
    expect(calls).toEqual([]);
  });

  test('keeps importing when the original visible project remains active', async () => {
    const a = {uuid: 'A', name: 'A', selected: true} as ModelProject;
    const {execution, calls, finishRead} = beginLocalImport(a);
    finishRead(a);
    const result = await execution;
    expect(typeof result === 'string' ? result : result.content[0].type).toBe(
      'text',
    );
    expect(calls).toEqual(['parse']);
  });

  test('reports a preview failure separately once the codec has run', async () => {
    const project = {uuid: 'A', name: 'A', selected: true} as ModelProject;
    screenshot.mockRejectedValueOnce(new Error('preview unavailable'));
    const {execution, calls, finishRead} = beginLocalImport(project);
    finishRead(project);
    const result = await execution;
    expect(calls).toEqual(['parse']);
    if (typeof result === 'string' || result.content[0].type !== 'text') {
      throw new Error('Expected a geometry import result.');
    }
    expect(result.content).toHaveLength(1);
    expect(JSON.parse(result.content[0].text)).toMatchObject({
      destination: 'current_project',
      preview_warning: 'preview unavailable',
    });
  });

  test('rejects a local import when its project becomes read-only during file reading', async () => {
    const a = {uuid: 'A', name: 'A', selected: true} as ModelProject;
    const {execution, calls, finishRead} = beginLocalImport(a);
    setProjectReadOnly(a, true);
    finishRead(a);
    try {
      await expect(execution).rejects.toThrow(/read-only/i);
      expect(calls).toEqual([]);
    } finally {
      setProjectReadOnly(a, false);
    }
  });

  test("uses Codec.load when Blockbench's start screen exposes Project as 0", () => {
    const calls: unknown[][] = [];
    const codec = {
      load(...args: unknown[]) {
        calls.push(['load', ...args]);
      },
      parse(...args: unknown[]) {
        calls.push(['parse', ...args]);
      },
    };
    const document = {'minecraft:geometry': []};

    expect(
      loadBedrockGeometryDocument(codec, document, 'D:\\models\\main.json', 0),
    ).toBe('created_project');
    expect(calls).toEqual([
      [
        'load',
        document,
        {path: 'D:\\models\\main.json', no_file: false},
        {switch_to_existing_tab: false},
      ],
    ]);
  });

  test('keeps the existing parse-in-place behavior when a project is open', () => {
    const calls: unknown[][] = [];
    const codec = {
      load(...args: unknown[]) {
        calls.push(['load', ...args]);
      },
      parse(...args: unknown[]) {
        calls.push(['parse', ...args]);
      },
    };
    const document = {'minecraft:geometry': []};

    expect(
      loadBedrockGeometryDocument(codec, document, '', {uuid: 'open-project'}),
    ).toBe('current_project');
    expect(calls).toEqual([
      ['parse', document, '', {switch_to_existing_tab: false}],
    ]);
  });

  test('rejects a start-screen import when the codec cannot create a project', () => {
    expect(() =>
      loadBedrockGeometryDocument({parse() {}}, {}, '', null),
    ).toThrow(/cannot create a project/i);
  });
});
