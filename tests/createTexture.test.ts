import {afterEach, expect, test} from 'bun:test';
import path from 'node:path';
import {textureTools} from '@/server/tools/texture';
import {setProjectReadOnly} from '@/src/features/readOnly/service';
import {installGlobals} from './helpers/host';

const createTexture = textureTools.find(
  tool => tool.name === 'create_texture',
)!;
let restore: () => void;

afterEach(() => restore());

function beginLoad(
  options: {data?: string; layer_name?: string; group?: string} = {},
) {
  const calls: string[] = [];
  const group = {name: 'material', uuid: 'group'};
  const project = {
    uuid: 'source',
    name: 'Source',
    selected: true,
    textures: [] as HostTexture[],
    texture_groups: [group],
  };
  const other = {uuid: 'other', selected: false, textures: []};
  const undo = {
    current_save: undefined as object | undefined,
    initEdit() {
      calls.push('begin');
      this.current_save = {};
    },
    finishEdit() {
      calls.push('commit');
      this.current_save = undefined;
    },
    cancelEdit(revert: boolean) {
      calls.push('revert:' + revert);
      this.current_save = undefined;
    },
  };

  // Hold the load event until the test has changed the visible tab or edit state.
  const loading: HostTexture[] = [];
  class HostTexture {
    img = Object.assign(new EventTarget(), {
      naturalWidth: 32,
      naturalHeight: 32,
    });
    width = 32;
    height = 32;
    internal = true;
    path = '';
    selected_layer?: {name: string};
    watching = false;

    fromDataURL() {
      loading.push(this);
    }

    fromFile(file: {path: string}) {
      loading.push(this);
      this.path = file.path;
      this.watching = true;
    }

    stopWatcher() {
      this.watching = false;
    }

    fillParticle() {}

    updateMaterial() {}

    getDataURL() {
      return 'data:image/png;base64,AAAA';
    }

    activateLayers(openEdit: boolean) {
      calls.push('layers:' + openEdit);
      this.selected_layer = {name: ''};
    }

    add() {
      calls.push('add');
      const duplicate =
        this.path && project.textures.find(t => t.path === this.path);
      if (duplicate) return duplicate;
      project.textures.push(this);
      return this;
    }

    remove() {
      calls.push('remove');
      project.textures.splice(project.textures.indexOf(this), 1);
    }
  }

  restore = installGlobals({
    ModelProject: {all: [project, other]},
    Texture: HostTexture,
    TextureGroup: {all: project.texture_groups},
    Undo: undo,
    Canvas: {updateAll() {}},
    PathModule: path.win32,
    window: {setTimeout, clearTimeout},
    localStorage: undefined,
  });
  const execution = createTexture.execute(
    createTexture.parameters.parse({
      name: 'created',
      data: 'data:image/png;base64,AAAA',
      ...options,
    }),
    {project: project as unknown as ModelProject},
  );
  const [texture] = loading;
  const complete = (event = 'load') =>
    texture.img.dispatchEvent(new Event(event));
  return {
    calls,
    project,
    other,
    texture,
    undo,
    execution,
    complete,
    HostTexture,
  };
}

test('a named layer belongs to the same Undo entry as its texture', async () => {
  const {calls, project, texture, complete, execution} = beginLoad({
    layer_name: 'Base',
  });
  expect(calls).toEqual([]);
  expect(project.textures).toHaveLength(0);
  complete();
  expect(await execution).toMatchObject({
    content: [{type: 'text'}, {type: 'image'}],
  });
  expect(calls).toEqual(['begin', 'add', 'layers:false', 'commit']);
  expect(project.textures[0]).toBe(texture);
  expect(texture.selected_layer?.name).toBe('Base');
});

test('a tab switch during file loading leaves both projects and their edits alone', async () => {
  const {project, other, calls, texture, complete, execution} = beginLoad({
    data: 'C:/textures/image.png',
  });
  project.selected = false;
  other.selected = true;
  complete();
  await expect(execution).rejects.toThrow(/visible Blockbench tab changed/i);
  expect([project.textures, other.textures, calls]).toEqual([[], [], []]);
  expect(texture.watching).toBe(false);
});

test('load errors release the temporary file watcher before an edit starts', async () => {
  const {texture, complete, execution, calls} = beginLoad({
    data: 'C:/textures/missing.png',
  });
  complete('error');
  await expect(execution).rejects.toThrow(/could not load/i);
  expect(texture.watching).toBe(false);
  expect(calls).toEqual([]);
});

test('respects a project lock applied during image loading', async () => {
  const {project, calls, complete, execution} = beginLoad();
  const target = project as unknown as ModelProject;
  setProjectReadOnly(target, true);
  try {
    complete();
    await expect(execution).rejects.toThrow(/read-only/i);
    expect(calls).toEqual([]);
  } finally {
    setProjectReadOnly(target, false);
  }
});

test('rejects a texture group removed while the image loads', async () => {
  const {project, calls, complete, execution} = beginLoad({group: 'material'});
  project.texture_groups.length = 0;
  complete();
  await expect(execution).rejects.toThrow(
    /texture group is no longer available/i,
  );
  expect(calls).toEqual([]);
});

test('leaves an edit started during the load untouched', async () => {
  const {undo, calls, complete, execution} = beginLoad();
  const userEdit = (undo.current_save = {});
  complete();
  await expect(execution).rejects.toThrow(/another Undo edit/i);
  expect(undo.current_save).toBe(userEdit);
  expect(calls).toEqual([]);
});

test('does not cancel an unrelated edit after the host replaces the token', async () => {
  const {texture, undo, calls, complete, execution} = beginLoad();
  const userEdit = {};
  texture.add = () => {
    undo.current_save = userEdit;
    throw new Error('add failed');
  };
  complete();
  await expect(execution).rejects.toThrow('add failed');
  expect(undo.current_save).toBe(userEdit);
  expect(calls).toEqual(['begin']);
});

test('a same-path collision preserves the original texture', async () => {
  const {project, texture, HostTexture, calls, complete, execution} = beginLoad(
    {data: 'C:/textures/shared.png'},
  );
  const existing = new HostTexture();
  existing.path = texture.path;
  project.textures.push(existing);
  complete();
  await expect(execution).rejects.toThrow(/texture already exists/i);
  expect(project.textures).toHaveLength(1);
  expect(project.textures[0]).toBe(existing);
  expect(calls).toEqual(['begin', 'add', 'revert:true']);
});

test('an error after add rolls back only the new texture', async () => {
  const {project, texture, calls, complete, execution} = beginLoad();
  texture.updateMaterial = () => {
    throw new Error('refresh failed');
  };
  complete();
  await expect(execution).rejects.toThrow('refresh failed');
  expect(project.textures).toHaveLength(0);
  expect(calls).toEqual(['begin', 'add', 'revert:true', 'remove']);
});
