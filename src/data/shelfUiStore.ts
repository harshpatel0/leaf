import { create } from 'zustand';

/** Which shelf folder is open (its tiles sit beside it, pushing the rest along), and which is being edited. */
export const useShelfStore = create<{
  openFolderId: string | null;
  /** The bubbles style: the open folder's apps springing out above its box (where that is on screen). */
  burst: { folderId: string; x: number; y: number; w: number; h: number } | null;
  editing: string | null;
}>(() => ({ openFolderId: null, burst: null, editing: null }));

export function openFolderEditor(folderId: string): void {
  useShelfStore.setState({ editing: folderId });
}

/** A folder as a draggable / droppable member key. */
export const folderKey = (folderId: string) => `folder:${folderId}`;

export function isFolderKey(key: string): boolean {
  return key.startsWith('folder:');
}
