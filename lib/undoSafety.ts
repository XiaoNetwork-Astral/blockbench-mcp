type HostUndo = UndoSystem & {current_selection_save?: UndoSelectionSave};

export function requireIdleUndo(): HostUndo {
  const undo = Undo as HostUndo;
  if (undo.current_save || undo.current_selection_save) {
    throw new Error(
      'Cannot start an edit while another Undo edit or selection edit is active.',
    );
  }
  return undo;
}

/** Keep selection changes synchronous and respect the user's history setting. */
export function editSelection(label: string, edit: () => void): void {
  const undo = requireIdleUndo();
  undo.initSelection();
  const token = undo.current_selection_save;
  try {
    edit();
    if (token && undo.current_selection_save === token) {
      undo.finishSelection(label);
    }
  } catch (error) {
    if (token && undo.current_selection_save === token) {
      undo.cancelSelection(true);
    }
    throw error;
  }
}

/**
 * Only an edit opened before the tool first yields is attributable to it.
 * While a file loads the user can start another edit, even in the same tab.
 * Tools that begin edits after awaiting must own their rollback locally.
 */
export async function withUndoRollback<T>(run: () => Promise<T>): Promise<T> {
  const undo = typeof Undo === 'undefined' ? undefined : Undo;
  if (!undo) return run();

  const previous = undo.current_save;
  const pending = run();
  const opened = undo.current_save;
  if (!opened || opened === previous) return pending;

  try {
    return await pending;
  } catch (error) {
    // If restoring fails, try to close the same edit without replacing the tool error.
    for (const revert of [true, false]) {
      if (Undo !== undo || undo.current_save !== opened) break;
      try {
        undo.cancelEdit(revert);
        break;
      } catch {
        continue;
      }
    }
    throw error;
  }
}
