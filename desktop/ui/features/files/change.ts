import { create } from 'zustand';

import type { DeskChangeFiles } from '@/desk/format';

import { ask, may, tell } from '../../link/link';
import { askYou } from '../../parts/Asking';
import { askName } from '../../parts/AskName';
import { kindOf } from '../../parts/kinds';
import type { Load } from '../transfers/drag';
import { problem } from '../transfers/take';
import { sendFiles } from '../transfers';

import { parentOf, RECENT, refresh, useFiles, type Placed } from './store';

/** Copying a big folder takes the phone a while. */
const WITHIN = 30 * 60_000;

/** Cut or copied here, to paste into another folder on the phone. */
export const useHeld = create<{ held: { paths: string[]; cut: boolean } | null }>()(() => ({ held: null }));

/** You went to another window: what you copy there is what you'll mean to paste. */
export const letGo = (): void => useHeld.setState({ held: null });

function allowed(): boolean {
  if (may('organise')) return true;
  tell('Your phone doesn’t let this computer change files. You can allow it there, in Leaf’s settings under LeafDesk: “Change files”.');
  return false;
}

/** Then shows the folder as it is, with what was changed chosen. */
async function change(what: DeskChangeFiles): Promise<void> {
  const { path } = useFiles.getState();
  try {
    const now = await ask('change', what, WITHIN);
    if (useFiles.getState().path === path) useFiles.setState({ chosen: new Set(now) });
  } finally {
    // Some of it may have happened even if not all did.
    if (useFiles.getState().path === path) refresh();
  }
}

/** Where new things go. Null: what's open isn't a folder. */
const here = (): string | null => {
  const { path } = useFiles.getState();
  return path === RECENT ? null : path;
};

export function newFolder(): void {
  const path = here();
  if (path === null || !allowed()) return;
  askName({ title: 'New folder', name: 'New folder', button: 'Make', onName: (name) => change({ do: 'folder', path, name }) });
}

export function rename({ path, name, folder }: Placed): void {
  if (allowed()) askName({ title: folder ? 'Rename folder' : 'Rename file', name, button: 'Rename', onName: (next) => change({ do: 'rename', path, name: next }) });
}

export function hold(items: Placed[], cut: boolean): void {
  if (items.length > 0 && allowed()) useHeld.setState({ held: { paths: items.map((item) => item.path), cut } });
}

/** What was cut or copied here, or files copied on this computer. */
export function paste(): void {
  const to = here();
  const { held } = useHeld.getState();
  if (!held) return void sendFiles('copied', to || undefined);
  if (to === null || !allowed()) return;
  if (held.cut) letGo();
  const many = held.paths.length === 1 ? '' : ` ${held.paths.length} items`;
  // Quick ones need no words.
  const slow = setTimeout(() => tell(held.cut ? `Moving${many}…` : `Copying${many}…`), 1500);
  change({ do: held.cut ? 'move' : 'copy', paths: held.paths, to }).catch(problem).finally(() => clearTimeout(slow));
}

/** Marks a folder as somewhere to drop things (`dropOn`). */
export const placeOf = (folder: string): string => `folder:${folder}`;

/** Dragging these: to another folder on the phone, or out to another app. */
export function carry(items: Placed[]): Load | null {
  if (items.length === 0) return null;
  const files = items.filter((item) => !item.folder).map(({ path }) => ({ path }));
  const pictured = items.find((item) => ['picture', 'video'].includes(kindOf(item)));
  return {
    label: items.length === 1 ? items[0].name : `${items.length} items`,
    files,
    still: pictured && { path: pictured.path },
    stays: files.length < items.length ? 'LeafDesk can’t take whole folders yet. Open it and drag the files.' : undefined,
    onto: (place, copying) => {
      if (!place.startsWith(placeOf(''))) return null;
      const to = place.slice(placeOf('').length);
      // Into itself, or where they all are already.
      if (items.some((item) => item.folder && (to === item.path || to.startsWith(`${item.path}/`)))) return null;
      if (!copying && items.every((item) => parentOf(item.path) === to)) return null;
      const name = to.split('/').at(-1) || 'Your phone';
      return { words: `${copying ? 'Copy' : 'Move'} to ${name}`, drop: () => shift(items, to, copying) };
    },
  };
}

function shift(items: Placed[], to: string, copying: boolean) {
  if (!allowed()) return;
  change({ do: copying ? 'copy' : 'move', paths: items.map((item) => item.path), to }).then(
    () => tell(`${copying ? 'Copied' : 'Moved'} ${items.length === 1 ? `“${items[0].name}”` : `${items.length} items`} to ${to.split('/').at(-1) || 'Your phone'}.`),
    problem,
  );
}

/** A copy beside each. */
export function duplicate(items: Placed[]): void {
  if (items.length > 0 && allowed()) change({ do: 'copy', paths: items.map((item) => item.path), to: parentOf(items[0].path) ?? '' }).catch(problem);
}

export function remove(items: Placed[]): void {
  if (items.length === 0 || !allowed()) return;
  const what = items.length === 1 ? `“${items[0].name}”` : `${items.length} items`;
  askYou(`Delete ${what}?`, `${items.some((item) => item.folder) ? 'Everything in it goes too. ' : ''}It’s deleted from your phone for good, and can’t be brought back.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => void change({ do: 'delete', paths: items.map((item) => item.path) }).catch(problem) },
  ]);
}

