import { isShortcutKey, shortcutKey, usePinnedStore, useShortcutRefsStore, type ShortcutRef } from '@/data/pinnedStore';
import { useTilesStore } from '@/data/tilesStore';
import { setPinnedShortcuts } from '@/native/shortcuts';

/**
 * Where a shortcut tile lives - it's in exactly one place: on the bottom
 * shelf, in a shelf folder, or in a drawer. Moving it takes it out of wherever
 * it was.
 */
export type ShortcutPlace = { kind: 'shelf' } | { kind: 'folder'; folderId: string } | { kind: 'newFolder' } | { kind: 'drawer'; drawerId: string };

export function placeShortcut(ref: ShortcutRef, place: ShortcutPlace): void {
  const key = shortcutKey(ref.packageName, ref.shortcutId);
  useShortcutRefsStore.getState().remember(ref);
  const pinned = usePinnedStore.getState();
  const tiles = useTilesStore.getState();
  const shelfItem = { kind: 'shortcut', ...ref } as const;

  switch (place.kind) {
    case 'shelf': {
      tiles.moveAppToDrawer(key, null);
      const folder = pinned.items.find((item) => item.kind === 'folder' && item.packageNames.includes(key));
      // Out of its folder, back onto the shelf just after it; or simply pinned.
      if (folder) pinned.removeFromFolder(folder.id, key);
      else pinned.pin(shelfItem);
      return;
    }
    case 'folder':
      tiles.moveAppToDrawer(key, null);
      pinned.addToFolder(place.folderId, key);
      return;
    case 'newFolder':
      tiles.moveAppToDrawer(key, null);
      pinned.createFolder(key);
      return;
    case 'drawer':
      // Off the shelf and out of any folder (an `app` target with the key clears folders).
      pinned.unpinTarget(shelfItem);
      pinned.unpinTarget({ kind: 'app', packageName: key });
      tiles.moveAppToDrawer(key, place.drawerId);
      return;
  }
}

/** Unpins a shortcut tile from wherever it is. */
export function removeShortcutTile(ref: ShortcutRef): void {
  const key = shortcutKey(ref.packageName, ref.shortcutId);
  const pinned = usePinnedStore.getState();
  pinned.unpinTarget({ kind: 'shortcut', ...ref });
  pinned.unpinTarget({ kind: 'app', packageName: key });
  useTilesStore.getState().moveAppToDrawer(key, null);
}

/** Package → the shortcut ids Leaf holds as tiles (shelf, folders, drawers). */
function heldShortcuts(): Map<string, string[]> {
  const held = new Map<string, Set<string>>();
  const add = (pkg: string, id: string) => {
    const set = held.get(pkg) ?? new Set<string>();
    set.add(id);
    held.set(pkg, set);
  };
  const addKey = (member: string) => {
    if (!isShortcutKey(member)) return;
    const rest = member.slice(3);
    const slash = rest.indexOf('/');
    if (slash > 0) add(rest.slice(0, slash), rest.slice(slash + 1));
  };
  for (const item of usePinnedStore.getState().items) {
    if (item.kind === 'shortcut') add(item.packageName, item.shortcutId);
    if (item.kind === 'folder') item.packageNames.forEach(addKey);
  }
  for (const drawer of useTilesStore.getState().drawers) drawer.packageNames.forEach(addKey);
  return new Map([...held].map(([pkg, ids]) => [pkg, [...ids].sort()]));
}

let syncing = false;

/**
 * Keeps Android's pinned-shortcut list in step with Leaf's shortcut tiles, as
 * launchers do for home-screen shortcuts: a pinned one stays valid (a chat
 * keeps opening that chat) even once the app drops it from its recent list.
 */
export function startShortcutPinSync(): void {
  if (syncing) return;
  syncing = true;
  let last = new Map<string, string>();
  const sync = () => {
    const next = heldShortcuts();
    const seen = new Map<string, string>();
    for (const [pkg, ids] of next) {
      const sig = ids.join('|');
      seen.set(pkg, sig);
      if (last.get(pkg) !== sig) void setPinnedShortcuts(pkg, ids);
    }
    // Packages with none left: unpin them all.
    for (const pkg of last.keys()) if (!next.has(pkg)) void setPinnedShortcuts(pkg, []);
    last = seen;
  };
  usePinnedStore.subscribe((state, prev) => {
    if (state.items !== prev.items) sync();
  });
  useTilesStore.subscribe((state, prev) => {
    if (state.drawers !== prev.drawers) sync();
  });
  sync();
}
