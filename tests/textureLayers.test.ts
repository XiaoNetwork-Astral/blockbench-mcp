import {afterEach, describe, expect, test} from 'bun:test';
import {paintTools} from '@/server/tools/paint';
import {createHostMocks} from './helpers/host';

const {setGlobal, restore} = createHostMocks();
afterEach(restore);
const layerTool = paintTools.find(
  tool => tool.name === 'texture_layer_management',
)!;

function makeTexture(
  uuid: string,
  layer: {name: string},
  onSelect: (texture: object) => void = () => {},
  onStop: () => void = () => {},
) {
  return {
    uuid,
    name: uuid,
    layers: [layer],
    selected_layer: layer,
    internal: true,
    saved: true,
    select() {
      onSelect(this);
    },
    stopWatcher() {
      onStop();
    },
    updateChangesAfterEdit() {},
  };
}

function runLayerTool(args: Record<string, unknown>, project: object) {
  // Host fixtures intentionally provide only the project fields used by this tool.
  return layerTool.execute(args, {project: project as unknown as ModelProject});
}

describe('texture layer safety', () => {
  describe('request validation and selection', () => {
    test('rejects invalid layer requests before selecting or detaching', async () => {
      let selected = 0,
        stopped = 0;
      const layer = {name: 'layer'};
      const texture = makeTexture(
        'target',
        layer,
        () => {
          selected++;
        },
        () => {
          stopped++;
        },
      );
      const project = {textures: [texture], saved: true};
      setGlobal('Project', project);
      setGlobal('Texture', {selected: null, getDefault: () => texture});
      setGlobal('ModelProject', {all: [project]});
      await expect(
        runLayerTool({action: 'set_opacity', texture_id: 'target'}, project),
      ).rejects.toThrow('opacity');
      expect([selected, stopped]).toEqual([0, 0]);
    });

    test('picker declares queued non-destructive state changes', () => {
      const picker = paintTools.find(
        tool => tool.name === 'color_picker_tool',
      )!;
      expect(picker.annotations?.readOnlyHint).toBe(false);
      expect(picker.annotations?.destructiveHint).toBe(false);
      expect(picker.writableProject).toBe(false);
    });

    test('validates the intended texture without activating it, including the default', async () => {
      let selects = 0,
        stops = 0;
      const activeLayer = {name: 'active'};
      const targetLayer = {name: 'target'};
      const countActivation = () => {
        selects++;
      };
      const countStop = () => {
        stops++;
      };
      const active = makeTexture(
        'active',
        activeLayer,
        countActivation,
        countStop,
      );
      const target = makeTexture(
        'target',
        targetLayer,
        countActivation,
        countStop,
      );
      const project = {textures: [active, target]};
      setGlobal('Project', project);
      setGlobal('Texture', {selected: active, getDefault: () => target});
      setGlobal('ModelProject', {all: [project]});
      for (const args of [
        {action: 'delete_layer', texture_id: 'target'},
        {action: 'merge_down', texture_id: 'target'},
        {action: 'move_layer', texture_id: 'target', target_index: 2},
        {action: 'rename_layer'},
      ]) {
        await expect(runLayerTool(args, project)).rejects.toThrow();
      }
      expect([selects, stops]).toEqual([0, 0]);
    });
  });

  describe('edits and rollback', () => {
    test('modifies the explicitly requested texture and uses the selected texture without an id', async () => {
      const activeLayer = {name: 'active'},
        targetLayer = {name: 'target'};
      const textureApi: {selected: unknown; getDefault: () => unknown} = {
        selected: null,
        getDefault: () => active,
      };
      const active = makeTexture('active', activeLayer, texture => {
        textureApi.selected = texture;
      });
      const target = makeTexture('target', targetLayer, texture => {
        textureApi.selected = texture;
      });
      textureApi.selected = active;
      const project = {textures: [active, target], saved: true};
      setGlobal('Project', project);
      setGlobal('Texture', textureApi);
      setGlobal('ModelProject', {all: [project]});
      let editedLayer: unknown;
      const undo = {
        current_save: undefined as unknown,
        initEdit(aspects: {layers?: unknown[]}) {
          editedLayer = aspects.layers?.[0];
          this.current_save = {};
        },
        finishEdit() {
          this.current_save = undefined;
        },
      };
      setGlobal('Undo', undo);
      setGlobal('updateInterfacePanels', () => {});
      setGlobal('BARS', {updateConditions() {}});
      await runLayerTool(
        {action: 'rename_layer', texture_id: 'target', layer_name: 'renamed'},
        project,
      );
      expect([activeLayer.name, targetLayer.name]).toEqual([
        'active',
        'renamed',
      ]);
      expect(editedLayer).toBe(target.selected_layer);
      expect(textureApi.selected).toBe(target);
      await runLayerTool(
        {action: 'rename_layer', layer_name: 'selected'},
        project,
      );
      expect([activeLayer.name, targetLayer.name]).toEqual([
        'active',
        'selected',
      ]);
      textureApi.selected = null;
      await runLayerTool(
        {action: 'rename_layer', layer_name: 'default'},
        project,
      );
      expect(activeLayer.name).toBe('default');
    });

    test('restores a layer when the host fails after changing it', async () => {
      const failure = new Error('host update failed');
      const layer = {name: 'original'};
      const texture = {
        ...makeTexture('texture', layer),
        updateChangesAfterEdit() {
          throw failure;
        },
      };
      const project = {textures: [texture], saved: true};
      const undo = {
        current_save: undefined as unknown,
        initEdit() {
          this.current_save = {name: layer.name};
        },
        finishEdit() {},
        cancelEdit(revert = false) {
          if (revert) layer.name = (this.current_save as {name: string}).name;
          this.current_save = undefined;
        },
      };
      setGlobal('Project', project);
      setGlobal('Texture', {selected: texture});
      setGlobal('ModelProject', {all: [project]});
      setGlobal('Undo', undo);
      await expect(
        runLayerTool({action: 'rename_layer', layer_name: 'partial'}, project),
      ).rejects.toThrow(failure);
      expect(layer.name).toBe('original');
      expect(undo.current_save).toBeUndefined();
    });

    test('does not disturb an existing edit or activate the target', async () => {
      const original = {};
      let selected = 0,
        stopped = 0,
        initialized = 0;
      const layer = {name: 'original'};
      const texture = {
        uuid: 'target',
        name: 'Target',
        layers: [layer],
        selected_layer: layer,
        select() {
          selected++;
        },
        stopWatcher() {
          stopped++;
        },
      };
      const project = {textures: [texture]};
      const undo = {
        current_save: original,
        initEdit() {
          initialized++;
        },
      };
      setGlobal('Project', project);
      setGlobal('Texture', {selected: null});
      setGlobal('ModelProject', {all: [project]});
      setGlobal('Undo', undo);
      await expect(
        runLayerTool(
          {action: 'rename_layer', texture_id: 'target', layer_name: 'new'},
          project,
        ),
      ).rejects.toThrow('another edit');
      expect([selected, stopped, initialized]).toEqual([0, 0, 0]);
      expect(undo.current_save).toBe(original);
      expect(layer.name).toBe('original');
    });

    test('preserves the write error and transaction if rollback itself fails', async () => {
      const failure = new Error('write failed');
      const token = {};
      const layer = {name: 'original'};
      const texture = {
        ...makeTexture('texture', layer),
        updateChangesAfterEdit() {
          throw failure;
        },
      };
      const project = {textures: [texture], saved: true};
      const undo = {
        current_save: undefined as unknown,
        initEdit() {
          this.current_save = token;
        },
        finishEdit() {},
        cancelEdit() {
          throw new Error('rollback failed');
        },
      };
      setGlobal('Project', project);
      setGlobal('Texture', {selected: texture});
      setGlobal('ModelProject', {all: [project]});
      setGlobal('Undo', undo);
      await expect(
        runLayerTool({action: 'rename_layer', layer_name: 'partial'}, project),
      ).rejects.toThrow(failure);
      expect(undo.current_save).toBe(token);
    });
  });
});
