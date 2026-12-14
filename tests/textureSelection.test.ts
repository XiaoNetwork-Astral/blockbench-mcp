import {afterEach, expect, test} from 'bun:test';
import {paintTools} from '@/server/tools/paint';
import {installGlobals} from './helpers/host';

let restoreHostGlobals: (() => void) | undefined;

afterEach(() => {
  restoreHostGlobals?.();
  restoreHostGlobals = undefined;
});

const tool = paintTools.find(item => item.name === 'texture_selection')!;

function fixture() {
  function matrix() {
    return {
      width: 4,
      height: 4,
      override: false as boolean | null,
      array: null as Int8Array | null,
      setOverride(value: boolean | null) {
        this.override = value;
      },
      changeSize(width: number, height: number) {
        this.width = width;
        this.height = height;
      },
    };
  }

  const textures: {
    selected: ReturnType<typeof texture> | null;
    getDefault: () => ReturnType<typeof texture>;
  } = {
    selected: null,
    getDefault: () => b,
  };
  function texture(uuid: string, name: string) {
    return {
      uuid,
      name,
      width: 4,
      height: 4,
      selection: matrix(),
      select() {
        textures.selected = this;
      },
    };
  }
  const a = texture('a', 'A');
  const b = texture('b', 'B');
  textures.selected = a;
  const project = {textures: [a, b]};
  const uv = {
    texture: a,
    updateSelectionOutline() {},
    vue: {updateTexture() {}},
  };

  // The host compares the displayed UV texture even if the operation targets
  // another texture. Native snapshots alone cannot restore B in this fixture.
  function snapshot() {
    const saved = uv.texture.selection.override;
    return {
      load() {
        uv.texture.selection.setOverride(saved);
      },
      matches() {
        return uv.texture.selection.override === saved;
      },
    };
  }

  type SavedSelection = ReturnType<typeof snapshot>;
  type HistoryEntry = {
    selection_before: SavedSelection;
    selection_post: SavedSelection;
  };
  let enabled = true;

  const undo = {
    current_selection_save: undefined as SavedSelection | undefined,
    history: [] as HistoryEntry[],
    index: 0,
    initSelection() {
      if (!enabled || this.current_selection_save) return;
      this.current_selection_save = snapshot();
      return this.current_selection_save;
    },
    finishSelection() {
      const before = this.current_selection_save;
      if (!before || !enabled) return;
      if (before.matches()) {
        this.current_selection_save = undefined;
        return;
      }
      this.history.length = this.index;
      const entry = {selection_before: before, selection_post: snapshot()};
      this.history.push(entry);
      this.index++;
      this.current_selection_save = undefined;
      return entry;
    },
    cancelSelection() {
      this.current_selection_save = undefined;
    },
    undo() {
      this.history[--this.index].selection_before.load();
    },
    redo() {
      this.history[this.index++].selection_post.load();
    },
  };

  restoreHostGlobals = installGlobals({
    Project: project,
    Texture: textures,
    UVEditor: uv,
    Undo: undo,
  });
  return {
    a,
    b,
    textures,
    project,
    undo,
    setEnabled(value: boolean) {
      enabled = value;
    },
  };
}

async function rectangle() {
  return tool.execute(
    {
      action: 'select_rectangle',
      texture_id: 'b',
      coordinates: {x1: 0, y1: 0, x2: 1, y2: 1},
      mode: 'create',
    },
    {project: null},
  );
}

test('undo and redo restore B while UV editor displays A', async () => {
  const {a, b, textures, undo} = fixture();
  expect(textures.selected).toBe(a);
  await rectangle();
  const after = Array.from(b.selection.array!);

  undo.undo();
  expect(b.selection.override).toBe(false);
  expect(a.selection.override).toBe(false);

  undo.redo();
  expect(Array.from(b.selection.array!)).toEqual(after);
  expect(textures.selected).toBe(a);
  expect(a.selection.override).toBe(false);
});

test('no change or invalid arguments leave history unopened', async () => {
  const {b, undo} = fixture();
  await tool.execute(
    {action: 'clear_selection', texture_id: 'b', mode: 'create'},
    {project: null},
  );
  await expect(
    tool.execute(
      {action: 'select_rectangle', texture_id: 'b', mode: 'create'},
      {project: null},
    ),
  ).rejects.toThrow('coordinates');
  expect(undo.history).toHaveLength(0);
  expect(b.selection.override).toBe(false);
});

test('disabled history still changes selection', async () => {
  const {b, undo, setEnabled} = fixture();
  setEnabled(false);
  await rectangle();
  expect(b.selection.override).toBe(null);
  expect(undo.history).toHaveLength(0);
});

test('existing selection edit remains untouched', async () => {
  const {b, undo} = fixture();
  const token = undo.initSelection()!;
  await expect(rectangle()).rejects.toThrow('another selection edit');
  expect(undo.current_selection_save).toBe(token);
  expect(b.selection.override).toBe(false);
});

test('failure restores the selection and closes the transaction', async () => {
  const {b, undo} = fixture();
  const old = b.selection.setOverride;
  let failed = false;
  b.selection.setOverride = function (value) {
    if (!failed) {
      failed = true;
      throw new Error('write failed');
    }
    old.call(this, value);
  };
  await expect(rectangle()).rejects.toThrow('write failed');
  expect(b.selection.override).toBe(false);
  expect(undo.current_selection_save).toBeUndefined();
});

test('undo and redo leave a removed or resized target untouched', async () => {
  const {a, b, project, undo} = fixture();
  await rectangle();

  project.textures = [a];
  b.selection.setOverride(true);
  undo.undo();
  expect(b.selection.override).toBe(true);
  expect(a.selection.override).toBe(false);

  project.textures.push(b);
  b.width = 8;
  undo.redo();
  expect(b.selection.override).toBe(true);
  expect(b.selection.width).toBe(4);
  expect(a.selection.override).toBe(false);
});

test('a new edit after undo replaces the redo branch', async () => {
  const {b, undo} = fixture();
  await rectangle();
  undo.undo();

  await tool.execute(
    {action: 'select_all', texture_id: 'b', mode: 'create'},
    {project: null},
  );
  expect(undo.history).toHaveLength(1);
  undo.undo();
  expect(b.selection.override).toBe(false);
  undo.redo();
  expect(b.selection.override).toBe(true);
});

test('saved history masks do not share pixels with the active selection', async () => {
  const {b, undo} = fixture();
  await rectangle();
  expect(b.selection.override).toBe(null);
  const activeMask = b.selection.array!;
  const expected = Array.from(activeMask);

  activeMask.fill(0);
  expect(Array.from(activeMask)).not.toEqual(expected);

  undo.undo();
  undo.redo();
  expect(Array.from(b.selection.array!)).toEqual(expected);
  expect(b.selection.array).not.toBe(activeMask);
});

test('full and empty masks retain compact state across undo and redo', async () => {
  const {b, undo} = fixture();
  await tool.execute(
    {action: 'select_all', texture_id: 'b', mode: 'create'},
    {project: null},
  );
  expect(b.selection.override).toBe(true);
  undo.undo();
  expect(b.selection.override).toBe(false);
  undo.redo();
  expect(b.selection.override).toBe(true);
});

test('normalizes mismatched dimensions and restores the calculated mask', async () => {
  const {b, undo} = fixture();
  b.selection.width = 3;
  b.selection.override = null;
  b.selection.array = new Int8Array(12).fill(1);
  await rectangle();
  expect(b.selection.width).toBe(4);
  expect(b.selection.override).toBe(null);
  const after = Array.from(b.selection.array!);

  undo.undo();
  expect(Boolean(b.selection.override)).toBe(false);
  undo.redo();
  expect(Array.from(b.selection.array!)).toEqual(after);
});
