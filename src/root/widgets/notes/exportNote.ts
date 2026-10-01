import { Directory, File } from 'expo-file-system';
import { Share } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';

/**
 * Exporting notes writes into a folder the user picked with Android's own folder picker: that grants Leaf
 * access to just that folder (and it's remembered), the way modern Android wants it - no storage-wide
 * permission, no guessing at paths.
 */
interface ExportFolderState {
  /** The folder the user picked (an Android document-tree URI); null: none yet, they'll be asked. */
  folderUri: string | null;
  folderName: string | null;
  setFolder: (uri: string | null, name: string | null) => void;
}

export const useExportFolderStore = create<ExportFolderState>()(
  persist(
    (set) => ({
      folderUri: null,
      folderName: null,
      setFolder: (folderUri, folderName) => set({ folderUri, folderName }),
    }),
    { name: 'canopy.notes.exportFolder', storage: createJSONStorage(() => mmkvStorage) },
  ),
);

export type ExportResult = { ok: true; where: string } | { ok: false; reason: string };

/** Opens the folder picker and remembers the choice. Resolves false if they backed out. */
export async function chooseExportFolder(): Promise<boolean> {
  try {
    const dir = await Directory.pickDirectoryAsync();
    useExportFolderStore.getState().setFolder(dir.uri, dir.name || 'Chosen folder');
    return true;
  } catch {
    return false;
  }
}

/** What the next export will write to, in words. */
export function exportFolderLabel(folderName: string | null): string {
  return folderName ?? 'Not chosen - you’ll pick one';
}

/** A name that isn't taken in `dir`: "Title.md", then "Title 2.md"... (some providers can't be listed, so it then stamps it). */
function freeName(dir: Directory, title: string): string {
  let taken = new Set<string>();
  try {
    taken = new Set(dir.list().map((entry) => entry.name));
  } catch {
    // Can't look inside (some providers): use the plain name.
  }
  if (!taken.has(`${title}.md`)) return `${title}.md`;
  for (let n = 2; n < 100; n += 1) if (!taken.has(`${title} ${n}.md`)) return `${title} ${n}.md`;
  return `${title} ${Date.now()}.md`;
}

function writeInto(folderUri: string, folderName: string | null, title: string, markdown: string): string {
  const dir = new Directory(folderUri);
  const name = freeName(dir, title);
  const file: File = dir.createFile(name, 'text/markdown');
  file.write(markdown);
  return `${folderName ?? 'your folder'}/${name}`;
}

/**
 * Writes the note as a .md file into the chosen folder. With no folder yet - or one the system no longer lets
 * Leaf into (it was deleted, or access was withdrawn) - the folder picker opens first.
 */
export async function exportNote(title: string, markdown: string): Promise<ExportResult> {
  const { folderUri, folderName } = useExportFolderStore.getState();
  if (folderUri) {
    try {
      return { ok: true, where: writeInto(folderUri, folderName, title, markdown) };
    } catch {
      // Access gone: forget the folder and ask again below.
      useExportFolderStore.getState().setFolder(null, null);
    }
  }
  if (!(await chooseExportFolder())) return { ok: false, reason: 'No folder chosen' };
  try {
    const picked = useExportFolderStore.getState();
    return { ok: true, where: writeInto(picked.folderUri as string, picked.folderName, title, markdown) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : 'Could not write the file' };
  }
}

/** The system share sheet with the note's Markdown. */
export async function shareNote(title: string, markdown: string): Promise<void> {
  try {
    await Share.share({ title, message: markdown });
  } catch {
    // Dismissed, or nothing to share with.
  }
}
