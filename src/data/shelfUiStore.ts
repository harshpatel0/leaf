import { create } from 'zustand';

/** Which shelf folder is sprung open (and where its box is on screen), and which is being edited. */
export const useShelfStore = create<{
  burst: { folderId: string; x: number; y: number; w: number; h: number } | null;
  editing: string | null;
}>(() => ({ burst: null, editing: null }));

export function openFolderEditor(folderId: string): void {
  useShelfStore.setState({ editing: folderId });
}

/** A folder as a draggable / droppable member key. */
export const folderKey = (folderId: string) => `folder:${folderId}`;

export function isFolderKey(key: string): boolean {
  return key.startsWith('folder:');
}
