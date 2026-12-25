import { Copy, Download, type LucideIcon } from 'lucide-react-native';

import type { DeskFileRef } from '@/desk/format';

import { host } from '../../link/host';
import { tell, useLink } from '../../link/link';
import { usePrefs, type Prefs } from '../../link/prefs';

type Way = Prefs['taking'];

export const WAYS: Record<Way, { label: string; Icon: LucideIcon; about: string }> = {
  copy: { label: 'Copy', Icon: Copy, about: 'Ready to paste into a folder, an editor or a chat. It’s kept in Downloads/LeafDesk/Copied, so projects that use it keep working.' },
  download: { label: 'Download', Icon: Download, about: 'Saved to Downloads/LeafDesk.' },
};

/** Files on their way to the clipboard, which they go on together once they're all here. */
const batches = new Set<{ left: Set<number>; here: number[] }>();

export const problem = (e: unknown): void => tell(`${e instanceof Error ? e.message : String(e)}.`);

/** Brings files here from the phone. `way`: as you've chosen in LeafDesk's settings, unless it's said. */
export async function take(files: DeskFileRef[], way: Way = usePrefs.getState().taking): Promise<void> {
  const { phone } = useLink.getState();
  if (!phone || files.length === 0) return;
  try {
    const ids = await Promise.all(files.map((what) => host.call('get_file', { phone, what, copied: way === 'copy' })));
    if (way === 'copy') {
      // Only the last thing you copied counts.
      batches.clear();
      batches.add({ left: new Set(ids), here: [] });
      early.forEach((state, id) => ended(id, state === 'done'));
    }
  } catch (e) {
    problem(e);
  }
}

/** Ended before their numbers were known here: a small file is quick. */
const early = new Map<number, string>();

/** A file from the phone is here, or won't be. */
export function ended(id: number, well: boolean): void {
  early.set(id, well ? 'done' : 'failed');
  if (early.size > 200) early.delete(early.keys().next().value as number);
  for (const batch of batches) {
    if (!batch.left.delete(id)) continue;
    if (well) batch.here.push(id);
    if (batch.left.size > 0) continue;
    batches.delete(batch);
    if (batch.here.length === 0) continue;
    const { length } = batch.here;
    host.call('copy_files', { ids: batch.here }).then(() => tell(length === 1 ? 'Copied. Paste it where you like.' : `Copied ${length} files. Paste them where you like.`), problem);
  }
}

/** Both ways, for a menu: yours first. */
export function waysToTake(files: DeskFileRef[]): { label: string; Icon: LucideIcon; onPress: () => void }[] {
  const { taking } = usePrefs.getState();
  const many = files.length > 1 ? ` ${files.length} files` : '';
  return ([taking, taking === 'copy' ? 'download' : 'copy'] as const).map((way) => ({ label: WAYS[way].label + many, Icon: WAYS[way].Icon, onPress: () => void take(files, way) }));
}
