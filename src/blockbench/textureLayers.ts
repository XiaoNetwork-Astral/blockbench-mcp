import {z} from 'zod';
import {layerBlendModeEnum, textureIdOptionalSchema} from '@/lib/zodObjects';
import {resolveTexture} from '@/lib/util';
import {prepareTextureForMutation} from '@/lib/textureSafety';

export const textureLayerManagementParameters = z.object({
  action: z
    .enum([
      'create_layer',
      'delete_layer',
      'duplicate_layer',
      'merge_down',
      'set_opacity',
      'set_blend_mode',
      'move_layer',
      'rename_layer',
      'flatten_layers',
    ])
    .describe('Layer management action.'),
  texture_id: textureIdOptionalSchema,
  layer_name: z.string().optional().describe('Name of the layer.'),
  opacity: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe('Layer opacity percentage.'),
  blend_mode: layerBlendModeEnum.optional().describe('Layer blend mode.'),
  target_index: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Target position for moving layers.'),
});

export function manageTextureLayer(
  project: ModelProject,
  {
    action,
    texture_id,
    layer_name,
    opacity,
    blend_mode,
    target_index,
  }: z.infer<typeof textureLayerManagementParameters>,
): string {
  const texture = resolveTexture(texture_id);

  // Resolving and validating a layer must not switch textures or stop file watchers.
  function edit(
    aspects: UndoAspects & {layers?: TextureLayer[]},
    label: string,
    apply: () => string,
  ): string {
    if (Undo.current_save) {
      throw new Error(
        'Cannot start an Undo edit while another edit is active.',
      );
    }
    prepareTextureForMutation(project, texture);
    if (Texture.selected !== texture) texture.select();

    Undo.initEdit(aspects);
    const token = Undo.current_save;
    let message: string;
    try {
      message = apply();
      Undo.finishEdit(label, aspects);
    } catch (error) {
      if (token && Undo.current_save === token) {
        try {
          Undo.cancelEdit(true);
        } catch {
          // The invocation guard can retry rollback. Keep the original error.
        }
      }
      throw error;
    }
    updateInterfacePanels();
    BARS.updateConditions();
    return message;
  }

  const bitmap = {textures: [texture], bitmap: true};
  if (action === 'create_layer') {
    return edit(bitmap, 'Create texture layer', () => {
      if (!texture.layers_enabled) texture.activateLayers(false);
      const name = layer_name ?? `Layer ${texture.layers.length + 1}`;
      const layer = new TextureLayer({name}, texture);
      layer.setSize(texture.width, texture.height);
      layer.addForEditing();
      return `Created layer "${layer.name}".`;
    });
  }

  if (action === 'flatten_layers') {
    if (!texture.layers_enabled) {
      throw new Error(
        `Texture "${texture.name}" does not have layers enabled.`,
      );
    }
    return edit(bitmap, 'Flatten texture layers', () => {
      texture.updateLayerChanges(true);
      texture.layers_enabled = false;
      texture.selected_layer = null;
      texture.layers.splice(0, texture.layers.length);
      UVEditor.vue.layer = null;
      return `Flattened all layers on texture "${texture.name}".`;
    });
  }

  // On activation Blockbench selects the first layer if none is selected.
  const layer =
    texture.selected_layer ??
    (texture !== Texture.selected && texture.layers_enabled
      ? texture.layers[0]
      : undefined);
  if (!layer) throw new Error('No layer is selected on this texture.');

  switch (action) {
    case 'delete_layer':
      if (texture.layers.length < 2)
        throw new Error('The only remaining layer cannot be deleted.');
      return edit(bitmap, 'Delete texture layer', () => {
        layer.remove(false);
        texture.updateChangesAfterEdit();
        return `Deleted layer "${layer.name}".`;
      });

    case 'duplicate_layer':
      return edit(bitmap, 'Duplicate texture layer', () => {
        const data = layer.getUndoCopy(true) as TextureLayerData;
        data.name = `${layer.name} copy`;
        const duplicate = new TextureLayer(data, texture);
        duplicate.addForEditing();
        texture.updateLayerChanges(true);
        return `Duplicated layer as "${duplicate.name}".`;
      });

    case 'merge_down':
      if (texture.layers.indexOf(layer) <= 0)
        throw new Error('The bottom layer cannot be merged down.');
      return edit(bitmap, 'Merge texture layer down', () => {
        layer.mergeDown(false);
        texture.updateChangesAfterEdit();
        return `Merged layer "${layer.name}" down.`;
      });

    case 'set_opacity':
      if (opacity === undefined) throw new Error('Layer opacity is required.');
      return edit({layers: [layer]}, 'Set texture layer opacity', () => {
        layer.opacity = opacity;
        texture.updateChangesAfterEdit();
        return `Set layer "${layer.name}" opacity to ${opacity}%.`;
      });

    case 'set_blend_mode':
      if (blend_mode === undefined)
        throw new Error('Layer blend mode is required.');
      return edit({layers: [layer]}, 'Set texture layer blend mode', () => {
        layer.blend_mode = blend_mode;
        texture.updateChangesAfterEdit();
        return `Set layer "${layer.name}" blend mode to ${blend_mode}.`;
      });

    case 'move_layer': {
      if (target_index === undefined)
        throw new Error('A target layer index is required.');
      if (target_index >= texture.layers.length) {
        throw new Error(
          `Target layer index ${target_index} is outside the 0-${texture.layers.length - 1} range.`,
        );
      }
      const currentIndex = texture.layers.indexOf(layer);
      if (currentIndex < 0)
        throw new Error('The selected layer is no longer in this texture.');
      return edit({textures: [texture]}, 'Move texture layer', () => {
        texture.layers.splice(currentIndex, 1);
        texture.layers.splice(target_index, 0, layer);
        texture.updateChangesAfterEdit();
        return `Moved layer "${layer.name}" to index ${target_index}.`;
      });
    }

    case 'rename_layer':
      if (layer_name === undefined)
        throw new Error('A new layer name is required.');
      return edit({layers: [layer]}, 'Rename texture layer', () => {
        const previousName = layer.name;
        layer.name = layer_name;
        texture.updateChangesAfterEdit();
        return `Renamed layer "${previousName}" to "${layer.name}".`;
      });
  }
}
