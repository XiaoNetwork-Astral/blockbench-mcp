import {afterEach, describe, expect, test} from 'bun:test';
import path from 'node:path';
import {
  assertExternalWriteAllowed,
  editTextureWithUndo,
  isolateProjectTextures,
  PROJECT_LOCAL_TEXTURE_EDIT_OPTIONS,
  prepareTextureForMutation,
  rememberProjectTextureDependencies,
} from '@/lib/textureSafety';
import {setProjectReadOnly} from '@/src/features/readOnly/service';
import {createHostMocks} from './helpers/host';

const {setGlobal: replaceGlobal, restore} = createHostMocks();

function project(uuid: string, texturePath: string, name = uuid) {
  const texture = {
    uuid: `${uuid}-texture`,
    id: '0',
    name: 'default.png',
    path: texturePath,
    relative_path: '',
    internal: false,
    saved: true,
    sync_to_project: 'other-project',
    source: '',
    stopWatcherCalls: 0,
    stopWatcher() {
      this.stopWatcherCalls += 1;
    },
    getDataURL() {
      return 'data:image/png;base64,AAAA';
    },
    convertToInternal(source: string) {
      this.internal = true;
      this.source = source;
      this.saved = false;
    },
  };
  return {
    project: {
      uuid,
      name,
      save_path: `D:\\models\\${uuid}.bbmodel`,
      export_path: '',
      saved: true,
      textures: [texture],
    },
    texture,
  };
}

afterEach(restore);

describe('project-scoped texture safety', () => {
  test("suppresses Painter's nested Undo ownership", () => {
    expect(PROJECT_LOCAL_TEXTURE_EDIT_OPTIONS).toEqual({
      no_undo_init: true,
      no_undo_finish: true,
    });
  });

  test('detaches external and cross-project synchronization before Undo snapshots', () => {
    replaceGlobal('PathModule', path.win32);
    const {project: target, texture} = project(
      'working',
      'D:\\workspace\\textures\\default.png',
    );

    prepareTextureForMutation(
      target as unknown as ModelProject,
      texture as unknown as Texture,
    );

    expect(texture.internal).toBe(true);
    expect(texture.source).toBe('data:image/png;base64,AAAA');
    expect(texture.path).toBe('D:\\workspace\\textures\\default.png');
    expect(texture.sync_to_project).toBe('');
    expect(texture.stopWatcherCalls).toBe(1);
    expect(texture.saved).toBe(true);
    expect(target.saved).toBe(true);
  });

  test('restores project and texture saved indicators after a single texture conversion', () => {
    replaceGlobal('PathModule', path.win32);
    const {project: target, texture} = project(
      'working',
      'D:\\workspace\\textures\\default.png',
    );
    texture.convertToInternal = function (source: string) {
      Object.assign(this, {internal: true, source, saved: false});
      target.saved = false;
    };

    prepareTextureForMutation(
      target as unknown as ModelProject,
      texture as unknown as Texture,
    );

    expect(texture.saved).toBe(true);
    expect(target.saved).toBe(true);
  });

  test('restores saved indicators when a single texture conversion throws', () => {
    replaceGlobal('PathModule', path.win32);
    const {project: target, texture} = project(
      'working',
      'D:\\workspace\\textures\\default.png',
    );
    texture.convertToInternal = function () {
      Object.assign(this, {saved: false});
      target.saved = false;
      throw new Error('conversion failed');
    };

    expect(() =>
      prepareTextureForMutation(
        target as unknown as ModelProject,
        texture as unknown as Texture,
      ),
    ).toThrow('conversion failed');
    expect(texture.saved).toBe(true);
    expect(target.saved).toBe(true);
  });

  test('scans dependencies once while isolating a project and preserves old paths', () => {
    const resolveCalls: string[] = [];
    replaceGlobal('PathModule', {
      ...path.win32,
      resolve(...parts: string[]) {
        resolveCalls.push(parts.join('/'));
        return path.win32.resolve(...parts);
      },
    });
    const {project: target} = project(
      'working',
      'D:\\workspace\\textures\\0.png',
    );
    target.textures = Array.from({length: 5}, (_, index) => ({
      ...target.textures[0],
      uuid: `texture-${index}`,
      path: `D:\\workspace\\textures\\${index}.png`,
      relative_path: `textures/${index}.png`,
    }));
    replaceGlobal('ModelProject', {all: [target]});

    isolateProjectTextures(target as unknown as ModelProject);

    expect(resolveCalls.length).toBe(15);
    expect(() =>
      assertExternalWriteAllowed(
        'D:\\workspace\\textures\\4.png',
        target as unknown as ModelProject,
        'test texture save',
      ),
    ).toThrow(/texture dependency/i);
    expect(
      (target.textures as Array<{internal: boolean}>).every(
        texture => texture.internal,
      ),
    ).toBe(true);
  });

  test('does not impose a second UUID-uniqueness authorization gate', () => {
    replaceGlobal('PathModule', path.win32);
    const {project: target, texture} = project(
      'working',
      'D:\\workspace\\textures\\default.png',
    );
    target.textures.push({...texture});
    replaceGlobal('ModelProject', {all: [target]});

    expect(() =>
      prepareTextureForMutation(
        target as unknown as ModelProject,
        texture as unknown as Texture,
      ),
    ).not.toThrow();
  });

  test("blocks a write that would alter another open project's texture dependency", () => {
    replaceGlobal('PathModule', path.win32);
    const storage = {
      value: null as string | null,
      getItem() {
        return this.value;
      },
      setItem(_key: string, value: string) {
        this.value = value;
      },
    };
    replaceGlobal('localStorage', storage);
    const shared = 'D:\\workspace\\textures\\default.png';
    const {project: baseline} = project('baseline', shared, 'baseline');
    const {project: working} = project('working', shared, 'working');
    replaceGlobal('ModelProject', {all: [baseline, working]});
    setProjectReadOnly(baseline as unknown as ModelProject, true);
    rememberProjectTextureDependencies(baseline as unknown as ModelProject);

    expect(() =>
      assertExternalWriteAllowed(
        shared,
        working as unknown as ModelProject,
        'test texture save',
      ),
    ).toThrow(/baseline.*read-only|read-only.*baseline/i);

    expect(() =>
      assertExternalWriteAllowed(
        'D:\\workspace\\textures\\working-only.png',
        working as unknown as ModelProject,
        'test texture save',
      ),
    ).not.toThrow();
  });

  test("permits only explicit texture saves to overwrite the working project's own dependency", () => {
    replaceGlobal('PathModule', path.win32);
    const ownTexturePath = 'D:\\workspace\\textures\\working.png';
    const {project: working} = project('working', ownTexturePath, 'working');
    replaceGlobal('ModelProject', {all: [working]});

    expect(() =>
      assertExternalWriteAllowed(
        ownTexturePath,
        working as unknown as ModelProject,
        'export_model',
      ),
    ).toThrow(/not an explicit texture save/i);
    expect(() =>
      assertExternalWriteAllowed(
        ownTexturePath,
        working as unknown as ModelProject,
        'save_texture',
        {allowOwnTextureDependency: true},
      ),
    ).not.toThrow();
    expect(() =>
      assertExternalWriteAllowed(
        working.save_path,
        working as unknown as ModelProject,
        'export_model',
      ),
    ).not.toThrow();
  });

  test('rejects one live texture object shared by multiple project tabs', () => {
    replaceGlobal('PathModule', path.win32);
    const {project: working, texture} = project(
      'working',
      'D:\\workspace\\textures\\working.png',
      'working',
    );
    const baseline = {
      ...working,
      uuid: 'baseline',
      name: 'baseline',
      textures: [texture],
    };
    replaceGlobal('ModelProject', {all: [baseline, working]});

    expect(() =>
      prepareTextureForMutation(
        working as unknown as ModelProject,
        texture as unknown as Texture,
      ),
    ).toThrow(/same live object in multiple projects/i);
    expect(() =>
      isolateProjectTextures(working as unknown as ModelProject),
    ).toThrow(/same live object in multiple projects/i);
  });

  test('preflights every project texture before detaching any shared object', () => {
    replaceGlobal('PathModule', path.win32);
    const {project: working, texture: first} = project(
      'working',
      'D:\\workspace\\textures\\first.png',
      'working',
    );
    const second = {
      ...first,
      uuid: 'shared-texture',
      path: 'D:\\workspace\\textures\\shared.png',
    };
    working.textures.push(second);
    const baseline = {
      ...working,
      uuid: 'baseline',
      name: 'baseline',
      textures: [second],
    };
    replaceGlobal('ModelProject', {all: [baseline, working]});

    expect(() =>
      isolateProjectTextures(working as unknown as ModelProject),
    ).toThrow(/same live object in multiple projects/i);
    expect(first.internal).toBe(false);
    expect(first.stopWatcherCalls).toBe(0);
    expect(second.internal).toBe(false);
    expect(second.stopWatcherCalls).toBe(0);
  });

  test('owns exactly one Undo transaction around Texture.edit', () => {
    replaceGlobal('PathModule', path.win32);
    const {project: working, texture} = project(
      'working',
      'D:\\workspace\\textures\\working.png',
      'working',
    );
    replaceGlobal('ModelProject', {all: [working]});
    const calls: string[] = [];
    let receivedOptions: Record<string, unknown> | null = null;
    let callbackRan = false;
    Object.assign(texture, {
      edit: (
        callback: (canvas: HTMLCanvasElement) => void,
        options: Record<string, unknown>,
      ) => {
        receivedOptions = options;
        callback({} as HTMLCanvasElement);
      },
    });
    replaceGlobal('Undo', {
      initEdit() {
        calls.push('init');
      },
      finishEdit() {
        calls.push('finish');
      },
      cancelEdit() {
        calls.push('cancel');
      },
    });

    editTextureWithUndo(
      working as unknown as ModelProject,
      texture as unknown as Texture,
      'test edit',
      () => {
        callbackRan = true;
      },
    );

    expect(calls).toEqual(['init', 'finish']);
    expect(callbackRan).toBe(true);
    expect(receivedOptions).toMatchObject({
      edit_name: 'test edit',
      no_undo_init: true,
      no_undo_finish: true,
    });
  });

  test('reverts pixels when a bitmap callback fails', () => {
    replaceGlobal('PathModule', path.win32);
    const {project: working, texture} = project(
      'working',
      'D:\\workspace\\texture.png',
      'working',
    );
    replaceGlobal('ModelProject', {all: [working]});
    let pixels = 'before';
    Object.assign(texture, {
      edit(callback: () => void) {
        callback();
      },
    });
    replaceGlobal('Undo', {
      initEdit() {},
      finishEdit() {
        throw new Error('Unexpected finish');
      },
      cancelEdit(revert: boolean) {
        if (revert) pixels = 'before';
      },
    });
    expect(() =>
      editTextureWithUndo(
        working as unknown as ModelProject,
        texture as unknown as Texture,
        'failing edit',
        () => {
          pixels = 'partial';
          throw new Error('paint failed');
        },
      ),
    ).toThrow('paint failed');
    expect(pixels).toBe('before');
  });

  test('records the active layer instead of the whole texture for layer edits', () => {
    replaceGlobal('PathModule', path.win32);
    const {project: working, texture} = project(
      'working',
      'D:\\workspace\\textures\\working.png',
      'working',
    );
    const layer = {uuid: 'layer'};
    Object.assign(texture, {
      layers_enabled: true,
      selected_layer: layer,
      edit(callback: (canvas: HTMLCanvasElement) => void) {
        callback({} as HTMLCanvasElement);
      },
    });
    replaceGlobal('ModelProject', {all: [working]});
    let aspects: Record<string, unknown> | undefined;
    replaceGlobal('Undo', {
      initEdit(value: Record<string, unknown>) {
        aspects = value;
      },
      finishEdit() {},
      cancelEdit() {},
    });

    editTextureWithUndo(
      working as unknown as ModelProject,
      texture as unknown as Texture,
      'layer edit',
      () => {},
      true,
    );

    expect(aspects).toEqual({
      bitmap: true,
      layers: [layer],
      selected_texture: true,
    });
  });
});
