import { Directory, File } from 'expo-file-system';
import { Share } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';
import { hasAllFilesAccess } from '@/native/apps';

/** Where Leaf writes notes when it has All files access and no folder was chosen. */
const DOCUMENTS_LEAF = 'file:///storage/emulated/0/Documents/Leaf';

interface ExportFolderState {
  /** A folder the user picked (an Android document-tree URI). null: Documents/Leaf. */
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

/** Asks the user for a folder to keep exported notes in, and remembers it. Resolves false if they backed out. */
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
  if (folderName) return folderName;
  return hasAllFilesAccess() ? 'Documents/Leaf' : 'Not set - you will be asked';
}

/** A name that isn't taken in `dir`: "Title.md", then "Title 2.md"... (SAF folders can't be probed, so it stamps them). */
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

/** Writes the note as a .md file to the chosen folder (asking for one if there isn't one and Documents/Leaf isn't open to us). */
export async function exportNote(title: string, markdown: string): Promise<ExportResult> {
  try {
    const { folderUri } = useExportFolderStore.getState();
    let dir: Directory;
    let label: string;
    if (folderUri) {
      dir = new Directory(folderUri);
      label = useExportFolderStore.getState().folderName ?? 'your folder';
    } else if (hasAllFilesAccess()) {
      dir = new Directory(DOCUMENTS_LEAF);
      dir.create({ intermediates: true, idempotent: true });
      label = 'Documents/Leaf';
    } else {
      if (!(await chooseExportFolder())) return { ok: false, reason: 'No folder chosen' };
      return exportNote(title, markdown);
    }
    const name = freeName(dir, title);
    const file: File = folderUri ? dir.createFile(name, 'text/markdown') : new File(dir, name);
    if (!folderUri) file.create();
    file.write(markdown);
    return { ok: true, where: `${label}/${name}` };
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
