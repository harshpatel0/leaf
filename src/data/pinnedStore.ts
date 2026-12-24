import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';

/**
 * Something pinned to the strip at the top of Tiles. A discriminated union so
 * new kinds slot in without touching the store:
 * - `app`: a single app, outside any drawer.
 * - `card`: a Root card shown as a slim strip. `cardId` is the Root card's id; the
 *   card framework registers how each card type renders pinned (see
 *   `components/pinned/registry`). The Live Notification card pins this way too,
 *   under the reserved id `LIVE_CARD_ID`, when the setting asks for it.
 * - `shortcut`: one of an app's shortcuts (a Wallet card, a chat) as its own tile
 *   on the shelf. Label and icon are kept so it draws at once.
 * - `folder`: several pinned apps in one box on the shelf; tapped, they spring out.
 */
export type PinnedItem =
  | { id: string; kind: 'app'; packageName: string }
  | { id: string; kind: 'card'; cardId: string }
  | { id: string; kind: 'shortcut'; packageName: string; shortcutId: string; label: string; iconUri: string | null }
  | { id: string; kind: 'folder'; name: string; packageNames: string[] };

export type PinnedFolder = Extract<PinnedItem, { kind: 'folder' }>;
export type PinnedShortcut = Extract<PinnedItem, { kind: 'shortcut' }>;

export type PinnedKind = PinnedItem['kind'];

/** Distributive Omit, so each union member keeps its own fields. */
type NewPinnedItem = PinnedItem extends infer T ? (T extends PinnedItem ? Omit<T, 'id'> : never) : never;

export const LIVE_CARD_ID = 'live-notification';

/**
 * A shortcut as a member of a folder or drawer: `sc:<package>/<shortcut id>`.
 * (Package names never contain ':', so these can't clash with an app.)
 */
export function shortcutKey(packageName: string, shortcutId: string): string {
  return `sc:${packageName}/${shortcutId}`;
}

export function isShortcutKey(member: string): boolean {
  return member.startsWith('sc:');
}

/** What a shortcut tile needs to draw and open, wherever it lives. */
export interface ShortcutRef {
  packageName: string;
  shortcutId: string;
  label: string;
  iconUri: string | null;
}

/**
 * Every shortcut that's been made a tile, by key - so one moved into a folder
 * or drawer still knows its name and icon. Kept even after it's unpinned
 * (tiny), so moving it around never loses them.
 */
export const useShortcutRefsStore = create<{ refs: Record<string, ShortcutRef>; remember: (ref: ShortcutRef) => void }>()(
  persist(
    (set) => ({
      refs: {},
      remember: (ref) => set((state) => ({ refs: { ...state.refs, [shortcutKey(ref.packageName, ref.shortcutId)]: ref } })),
    }),
    {
      name: 'canopy.shortcutRefs',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({ refs: state.refs }),
    },
  ),
);

/** The shelf item for a folder / drawer member: an app, or a shortcut tile. */
function shelfItemFor(member: string, id: string): PinnedItem {
  const ref = isShortcutKey(member) ? useShortcutRefsStore.getState().refs[member] : undefined;
  if (ref) return { id, kind: 'shortcut', ...ref };
  return { id, kind: 'app', packageName: member };
}

/**
 * A shelf item's member key - what drag and drop calls it: the app's package,
 * `sc:<package>/<id>` for a shortcut, `folder:<id>` for a folder.
 */
export function shelfKey(item: PinnedItem): string {
  switch (item.kind) {
    case 'app':
      return item.packageName;
    case 'shortcut':
      return shortcutKey(item.packageName, item.shortcutId);
    case 'folder':
      return `folder:${item.id}`;
    case 'card':
      return `card:${item.cardId}`;
  }
}

/** A shelf item is this member (the app, or the shortcut tile). */
function isMember(item: PinnedItem, member: string): boolean {
  return (
    (item.kind === 'app' && item.packageName === member) ||
    (item.kind === 'shortcut' && shortcutKey(item.packageName, item.shortcutId) === member)
  );
}

/** Stable identity for an item regardless of its generated id - used to dedupe. */
function targetKey(item: NewPinnedItem | PinnedItem): string {
  switch (item.kind) {
    case 'app':
      return `app:${item.packageName}`;
    case 'card':
      return `card:${item.cardId}`;
    case 'shortcut':
      return `shortcut:${item.packageName}/${item.shortcutId}`;
    case 'folder':
      // Folders aren't deduped by content: each is its own (made with createFolder).
      return 'id' in item ? `folder:${item.id}` : `folder:${item.name}:${item.packageNames.join(',')}`;
  }
}

/** The items with `pkg` taken out of every folder (and folders left empty dropped). */
function withoutInFolders(items: PinnedItem[], pkg: string): PinnedItem[] {
  return items.flatMap((item) => {
    if (item.kind !== 'folder' || !item.packageNames.includes(pkg)) return [item];
    const packageNames = item.packageNames.filter((p) => p !== pkg);
    return packageNames.length > 0 ? [{ ...item, packageNames }] : [];
  });
}

function insertBefore(list: string[], key: string, beforeKey?: string): string[] {
  const at = beforeKey ? list.indexOf(beforeKey) : -1;
  return at < 0 ? [...list, key] : [...list.slice(0, at), key, ...list.slice(at)];
}

interface PinnedState {
  items: PinnedItem[];
  pin: (item: NewPinnedItem) => void;
  unpin: (id: string) => void;
  /** Unpin whatever matches the target (e.g. the app with this package), if pinned. */
  unpinTarget: (item: NewPinnedItem) => void;
  move: (id: string, delta: -1 | 1) => void;
  /** Drag-and-drop: pin the app (if it isn't) and place it just before `beforePackage` among the pinned apps (end if null). */
  placeApp: (packageName: string, beforePackage: string | null) => void;
  /**
   * Drag and drop on the shelf: puts the member (app, shortcut or folder key)
   * just before `beforeKey` (the end when null) - out of any folder it was in,
   * and onto the shelf if it wasn't there.
   */
  placeShelfItem: (key: string, beforeKey: string | null) => void;
  /** Takes an app or shortcut off the shelf and out of any folder (it may live in a drawer instead). */
  removeFromShelf: (key: string) => void;
  /** A new folder on the shelf holding `packageName` (an app, or a shortcut key), where it was. Returns its id. */
  createFolder: (packageName: string, name?: string) => string;
  /** Moves the app into the folder (out of the shelf, or out of another folder), at the end or just before `beforeKey`. Also reorders within a folder. */
  addToFolder: (folderId: string, packageName: string, beforeKey?: string) => void;
  /** Takes the app out of its folder, back onto the shelf just after the folder. */
  removeFromFolder: (folderId: string, packageName: string) => void;
  renameFolder: (folderId: string, name: string) => void;
  /** Breaks the folder up: its apps go back onto the shelf where it was. */
  ungroupFolder: (folderId: string) => void;
}

let nextId = 0;
const makeId = () => `pin_${Date.now()}_${nextId++}`;

export const usePinnedStore = create<PinnedState>()(
  persist(
    (set) => ({
      items: [],

      pin: (item) =>
        set((state) => {
          const key = targetKey(item);
          if (state.items.some((existing) => targetKey(existing) === key)) return state;
          return { items: [...state.items, { ...item, id: makeId() } as PinnedItem] };
        }),

      unpin: (id) => set((state) => ({ items: state.items.filter((item) => item.id !== id) })),

      unpinTarget: (item) =>
        set((state) => {
          const key = targetKey(item);
          const kept = state.items.filter((existing) => targetKey(existing) !== key);
          // Unpinning an app also takes it out of any folder.
          return { items: item.kind === 'app' ? withoutInFolders(kept, item.packageName) : kept };
        }),

      placeShelfItem: (key, beforeKey) =>
        set((state) => {
          if (key === beforeKey) return state;
          const existing = state.items.find((item) => shelfKey(item) === key);
          const moving = existing ?? (key.startsWith('folder:') ? null : shelfItemFor(key, makeId()));
          if (!moving) return state;
          const rest = withoutInFolders(
            state.items.filter((item) => item !== existing),
            key,
          );
          const at = beforeKey ? rest.findIndex((item) => shelfKey(item) === beforeKey) : -1;
          if (at < 0) return { items: [...rest, moving] };
          return { items: [...rest.slice(0, at), moving, ...rest.slice(at)] };
        }),

      removeFromShelf: (key) =>
        set((state) => ({
          items: withoutInFolders(
            state.items.filter((item) => !isMember(item, key)),
            key,
          ),
        })),

      createFolder: (packageName, name = 'Folder') => {
        const id = makeId();
        set((state) => {
          const folder: PinnedItem = { id, kind: 'folder', name, packageNames: [packageName] };
          const at = state.items.findIndex(
            (item) => isMember(item, packageName) || (item.kind === 'folder' && item.packageNames.includes(packageName)),
          );
          const rest = withoutInFolders(
            state.items.filter((item) => !isMember(item, packageName)),
            packageName,
          );
          if (at < 0) return { items: [...rest, folder] };
          const insertAt = Math.min(at, rest.length);
          return { items: [...rest.slice(0, insertAt), folder, ...rest.slice(insertAt)] };
        });
        return id;
      },

      addToFolder: (folderId, packageName, beforeKey) =>
        set((state) => ({
          items: state.items
            .filter((item) => !isMember(item, packageName))
            // The target folder is never dropped as empty, even when this is its only app (dropped back onto it).
            .flatMap((item): PinnedItem[] =>
              item.kind === 'folder' && item.id === folderId
                ? [{ ...item, packageNames: insertBefore(item.packageNames.filter((p) => p !== packageName), packageName, beforeKey) }]
                : withoutInFolders([item], packageName),
            ),
        })),

      removeFromFolder: (folderId, packageName) =>
        set((state) => {
          const at = state.items.findIndex((item) => item.id === folderId);
          const items = withoutInFolders(state.items, packageName);
          const app = shelfItemFor(packageName, makeId());
          // Just after the folder (or where it was, if that emptied it).
          const folderStill = items.findIndex((item) => item.id === folderId);
          const insertAt = folderStill >= 0 ? folderStill + 1 : Math.max(0, Math.min(at, items.length));
          return { items: [...items.slice(0, insertAt), app, ...items.slice(insertAt)] };
        }),

      renameFolder: (folderId, name) =>
        set((state) => ({
          items: state.items.map((item) => (item.kind === 'folder' && item.id === folderId ? { ...item, name } : item)),
        })),

      ungroupFolder: (folderId) =>
        set((state) => ({
          items: state.items.flatMap((item): PinnedItem[] =>
            item.kind === 'folder' && item.id === folderId
              ? item.packageNames.map((member) => shelfItemFor(member, makeId()))
              : [item],
          ),
        })),

      placeApp: (packageName, beforePackage) =>
        set((state) => {
          const existing = state.items.find((item) => item.kind === 'app' && item.packageName === packageName);
          const moving: PinnedItem = existing ?? { id: makeId(), kind: 'app', packageName };
          // Dragged out of a folder onto the shelf: it leaves the folder.
          const rest = withoutInFolders(
            state.items.filter((item) => item !== existing),
            packageName,
          );
          const at = beforePackage ? rest.findIndex((item) => item.kind === 'app' && item.packageName === beforePackage) : -1;
          if (at < 0) return { items: [...rest, moving] };
          return { items: [...rest.slice(0, at), moving, ...rest.slice(at)] };
        }),

      move: (id, delta) =>
        set((state) => {
          const from = state.items.findIndex((item) => item.id === id);
          const to = from + delta;
          if (from < 0 || to < 0 || to >= state.items.length) return state;
          const items = [...state.items];
          [items[from], items[to]] = [items[to], items[from]];
          return { items };
        }),
    }),
    {
      name: 'canopy.pinned',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({ items: state.items }),
    },
  ),
);

/** Pinned to the shelf - on its own or inside a folder there. */
export function isAppPinned(items: PinnedItem[], packageName: string): boolean {
  return items.some(
    (item) =>
      (item.kind === 'app' && item.packageName === packageName) ||
      (item.kind === 'folder' && item.packageNames.includes(packageName)),
  );
}

/** The folder holding this app, if any. */
export function folderOf(items: PinnedItem[], packageName: string): PinnedFolder | null {
  const found = items.find((item) => item.kind === 'folder' && item.packageNames.includes(packageName));
  return found && found.kind === 'folder' ? found : null;
}

export function isShortcutPinned(items: PinnedItem[], packageName: string, shortcutId: string): boolean {
  return items.some((item) => item.kind === 'shortcut' && item.packageName === packageName && item.shortcutId === shortcutId);
}

/** Anything that sits on the bottom shelf (everything but cards). */
export function isShelfItem(item: PinnedItem): boolean {
  return item.kind !== 'card';
}
