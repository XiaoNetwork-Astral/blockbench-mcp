import {selectedMask, writeSelectedMask} from '@/src/blockbench/painting';

type SelectionUndo = UndoSystem & {current_selection_save?: UndoSelectionSave};

interface SavedMask {
  width: number;
  height: number;
  pixels: boolean | Int8Array;
}

function snapshot(selection: IntMatrix): SavedMask {
  const {width, height, override, array} = selection;
  return {width, height, pixels: override ?? array?.slice() ?? false};
}

function restore(
  selection: IntMatrix,
  {width, height, pixels}: SavedMask,
): void {
  selection.changeSize(width, height);
  if (typeof pixels === 'boolean') {
    selection.setOverride(pixels);
  } else {
    selection.override = null;
    selection.array = pixels.slice();
  }
}

// Native selection snapshots normally read the UV editor, which may be showing a
// different texture. Only the snapshots owned by this edit restore the target mask.
function bindMask(
  save: UndoSelectionSave,
  project: ModelProject,
  uuid: string,
  mask: SavedMask,
): void {
  save.load = () => {
    if (Project !== project) return;
    const matches = project.textures.filter(texture => texture.uuid === uuid);
    if (matches.length !== 1) return;
    const texture = matches[0];
    const {selection} = texture;
    if (
      texture.width !== mask.width ||
      texture.height !== mask.height ||
      selection.width !== mask.width ||
      selection.height !== mask.height
    )
      return;

    restore(selection, mask);
    if (UVEditor.texture === texture) UVEditor.updateSelectionOutline();
  };
}

export function editTextureSelection(
  texture: Texture,
  transform: (current: Uint8Array) => Uint8Array,
): void {
  const {width, height, selection} = texture;
  const resized = selection.width !== width || selection.height !== height;
  // IntMatrix.changeSize clears custom masks but preserves full/empty overrides.
  const current = resized
    ? new Uint8Array(width * height).fill(Number(selection.override === true))
    : selectedMask(selection);
  const next = transform(current);
  if (!resized && current.every((value, i) => value === next[i])) return;

  const undo = Undo as SelectionUndo;
  if (undo.current_selection_save) {
    throw new Error(
      'Cannot start a selection edit while another selection edit is active.',
    );
  }

  const project = Project;
  const original = snapshot(selection);
  const before = resized
    ? {width, height, pixels: selection.override === true}
    : original;
  // Blockbench 5.1 and 5.2 return the new selection save, or undefined when
  // selection history is disabled. The 5.1 declarations instead say UndoEntry.
  let token: UndoSelectionSave | undefined;
  try {
    token = undo.initSelection({}) as unknown as UndoSelectionSave | undefined;
    if (resized) selection.changeSize(width, height);
    writeSelectedMask(selection, next);

    if (token) {
      // The target masks already differ. Let the host handle its own history,
      // limits, events and redo branching without comparing unrelated UV data.
      token.matches = () => false;
      const entry = undo.finishSelection('Texture selection', {});
      if (entry?.selection_before && entry.selection_post) {
        bindMask(entry.selection_before, project, texture.uuid, before);
        bindMask(
          entry.selection_post,
          project,
          texture.uuid,
          snapshot(selection),
        );
      }
    }
  } catch (error) {
    restore(selection, original);
    throw error;
  } finally {
    if (
      undo.current_selection_save &&
      (!token || undo.current_selection_save === token)
    ) {
      undo.cancelSelection(false);
    }
  }
  if (UVEditor.texture === texture) UVEditor.updateSelectionOutline();
}
