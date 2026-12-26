import { Copy, Download, type LucideIcon } from 'lucide-react-native';
import { create } from 'zustand';

import type { DeskFileRef } from '@/desk/format';

import { needFast } from '../../link/direct';
import { host } from '../../link/host';
import { tell, useLink } from '../../link/link';
import { usePrefs, type Prefs } from '../../link/prefs';

type Way = Prefs['taking'];

export const WAYS: Record<Way, { label: string; Icon: LucideIcon; about: string }> = {
  copy: { label: 'Copy', Icon: Copy, about: 'Ready to paste into a folder, an editor or a chat. It’s kept in Downloads/LeafDesk/Copied, so projects that use it keep working.' },
  download: { label: 'Download', Icon: Download, about: 'Saved to Downloads/LeafDesk.' },
};

export const problem = (e: unknown): void => tell(`${e instanceof Error ? e.message : String(e)}.`);

/** How the last few files ended: a small one can be here before its number is known. */
const early = new Map<number, boolean>();
const waiting = new Map<number, (well: boolean) => void>();

/** A file from the phone is here, or won't be. */
export function ended(id: number, well: boolean): void {
  early.set(id, well);
  if (early.size > 200) early.delete(early.keys().next().value as number);
  waiting.get(id)?.(well);
  waiting.delete(id);
}

/** Brings files to where copied ones are kept. Gives the numbers of those that came, once they all have or won't. */
export async function bringHere(files: DeskFileRef[]): Promise<number[]> {
  const { phone } = useLink.getState();
  if (!phone || !(await needFast())) return [];
  const ids = await Promise.all(files.map((what) => host.call('get_file', { phone, what, copied: true })));
  const well = await Promise.all(ids.map((id) => early.get(id) ?? new Promise<boolean>((resolve) => waiting.set(id, resolve))));
  return ids.filter((_, i) => well[i]);
}

/** Only the last thing you copied counts. */
let copies = 0;

/** The numbers of the files LeafDesk last put on the clipboard. */
export const useOnClipboard = create<{ ids: number[] }>()(() => ({ ids: [] }));

/** Brings files here from the phone. `way`: as you've chosen in LeafDesk's settings, unless it's said. */
export async function take(files: DeskFileRef[], way: Way = usePrefs.getState().taking): Promise<void> {
  const { phone } = useLink.getState();
  if (!phone || files.length === 0) return;
  try {
    if (way === 'download' && !(await needFast())) return;
    if (way === 'download') return void (await Promise.all(files.map((what) => host.call('get_file', { phone, what, copied: false }))));
    const mine = ++copies;
    const ids = await bringHere(files);
    if (mine !== copies || ids.length === 0) return;
    await host.call('copy_files', { ids });
    useOnClipboard.setState({ ids });
    tell(ids.length === 1 ? 'Copied. Paste it where you like.' : `Copied ${ids.length} files. Paste them where you like.`);
  } catch (e) {
    problem(e);
  }
}

/** Both ways, for a menu: yours first. */
export function waysToTake(files: DeskFileRef[]): { label: string; Icon: LucideIcon; onPress: () => void }[] {
  const { taking } = usePrefs.getState();
  const many = files.length > 1 ? ` ${files.length} files` : '';
  return ([taking, taking === 'copy' ? 'download' : 'copy'] as const).map((way) => ({ label: WAYS[way].label + many, Icon: WAYS[way].Icon, onPress: () => void take(files, way) }));
}
