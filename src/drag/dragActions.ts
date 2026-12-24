import * as IntentLauncher from 'expo-intent-launcher';
import { AppState } from 'react-native';

import { PageId } from '@/consts/pages';
import { useAppSheetStore } from '@/data/appSheetStore';
import { uninstallWebApp } from '@/data/installedAppsStore';
import { folderOf, isAppPinned, isShortcutKey, shelfKey, usePinnedStore, useShortcutRefsStore } from '@/data/pinnedStore';
import { isFolderKey, openFolderEditor, useShelfStore } from '@/data/shelfUiStore';
import { removeShortcutTile } from '@/data/shortcutTiles';
import { findDrawerOf, useTilesStore } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';
import { measureDropTargets, useDragStore, type DragItem } from '@/drag/dragStore';
import { bounce } from '@/launch/bounce';
import { haptics, intentHaptic } from '@/utils/haptics';

/** Hovering a closed drawer's name this long opens it, so you can drop at a spot inside. */
const OPEN_DRAWER_HOVER_MS = 550;
/** Targets move while dragging (pages slide, drawers open): re-measure this often. */
const MEASURE_EVERY_MS = 250;

let measureTimer: ReturnType<typeof setInterval> | null = null;
let hoverTimer: ReturnType<typeof setTimeout> | null = null;
/** Over a drop target on purpose (still there 50 ms later), not just passing across it. */
const dropIntent = intentHaptic(() => haptics.hover());

/**
 * Held long enough: its sheet opens - the app's, the shortcut's, or the folder
 * editor. Moving on from here starts a drag instead. `pkg` is the member key.
 */
export function onTileHeld(pkg: string, label: string) {
  haptics.grow();
  useDragStore.setState({ holding: true });
  if (isFolderKey(pkg)) {
    openFolderEditor(pkg.slice('folder:'.length));
    return;
  }
  const ref = isShortcutKey(pkg) ? useShortcutRefsStore.getState().refs[pkg] : undefined;
  if (ref) {
    useAppSheetStore.getState().open({ packageName: ref.packageName, label: ref.label, shortcut: { shortcutId: ref.shortcutId, iconUri: ref.iconUri } });
    return;
  }
  useAppSheetStore.getState().open({ packageName: pkg, label });
}

/** Held on something inside an open sheet (a shortcut row): no sheet to open, but page swipes stand aside and a drag can start. */
export function onSheetItemHeld() {
  haptics.grow();
  useDragStore.setState({ holding: true });
}

/** Released (or cancelled) - page swipes come back. */
export function onTileReleased() {
  useDragStore.setState({ holding: false });
}

/** The finger moved off after the hold: put the sheet down and drag, from the Drawer page over to Tiles. */
export function beginDrag(item: DragItem) {
  useAppSheetStore.getState().close();
  useShelfStore.setState({ editing: null });
  useDragStore.setState({ drag: item, hover: null });
  haptics.grow();
  if (useUiStore.getState().currentPage !== PageId.Tiles) useUiStore.getState().setCurrentPage(PageId.Tiles);
  void measureDropTargets();
  if (measureTimer) clearInterval(measureTimer);
  measureTimer = setInterval(() => void measureDropTargets(), MEASURE_EVERY_MS);
}

export function setDragHover(id: string | null) {
  const changed = useDragStore.getState().hover !== id;
  useDragStore.setState({ hover: id });
  dropIntent.leave();
  if (hoverTimer) clearTimeout(hoverTimer);
  hoverTimer = null;
  if (id && changed) dropIntent.enter();
  if (id?.startsWith('drawer:')) {
    const drawerId = id.slice('drawer:'.length);
    hoverTimer = setTimeout(() => {
      const tiles = useTilesStore.getState();
      if (!tiles.openDrawerIds.includes(drawerId)) {
        tiles.toggleDrawer(drawerId);
        haptics.grow();
      }
    }, OPEN_DRAWER_HOVER_MS);
  }
}

function stop() {
  dropIntent.leave();
  haptics.stop();
  if (measureTimer) clearInterval(measureTimer);
  if (hoverTimer) clearTimeout(hoverTimer);
  measureTimer = null;
  hoverTimer = null;
  useDragStore.setState({ drag: null, hover: null, holding: false });
}

let resetStarted = false;

/**
 * Leaving Leaf mid-hold or mid-drag (an app opened from the sheet, the home
 * button) can leave the gesture's release unsent: Tiles would then hold still - 
 * no scrolling, no swipes - when you come back. Nothing can be held while
 * Leaf is away, so going to the background drops it.
 */
export function startDragResetSync(): void {
  if (resetStarted) return;
  resetStarted = true;
  AppState.addEventListener('change', (state) => {
    if (state === 'active') return;
    const { drag, holding, hover } = useDragStore.getState();
    if (drag || holding || hover) stop();
  });
}

/** Let go over `target` (or nothing, which leaves everything as it was). */
export function finishDrag(target: string | null) {
  const item = useDragStore.getState().drag;
  stop();
  if (!item || !target) return;
  const { pkg, source } = item;
  const tiles = useTilesStore.getState();
  const pinned = usePinnedStore.getState();
  // `pkg` is a member key: an app, a shortcut (`sc:`), or a folder (`folder:`).
  const isShortcut = isShortcutKey(pkg);
  const isFolder = isFolderKey(pkg);
  const onShelf = pinned.items.some((i) => shelfKey(i) === pkg) || !!folderOf(pinned.items, pkg);
  const wasPinned = isShortcut ? onShelf : isAppPinned(pinned.items, pkg);

  // Folders live on the shelf only: they can be moved along it, or broken up.
  if (isFolder && !(target.startsWith('pinned:') || target.startsWith('folder:') || target === 'zone:unpin')) return;

  // Into a drawer (at a tile, its + or its name). From the shelf it's a move:
  // it leaves the shelf (and any folder). A shortcut lives in one place only.
  const intoDrawer = (drawerId: string, beforePkg: string | null) => {
    const from = findDrawerOf(tiles.drawers, pkg)?.id ?? null;
    if (from !== drawerId) tiles.moveAppToDrawer(pkg, drawerId);
    if (beforePkg) {
      const list = useTilesStore.getState().drawers.find((d) => d.id === drawerId)?.packageNames ?? [];
      const at = list.indexOf(beforePkg);
      if (at >= 0) useTilesStore.getState().moveAppToIndex(drawerId, pkg, at);
    }
    if (source.kind === 'pinned' || isShortcut) pinned.removeFromShelf(pkg);
  };
  /** Onto the shelf (before `beforeKey`, else at the end); a shortcut leaves its drawer. */
  const ontoShelf = (beforeKey: string | null) => {
    pinned.placeShelfItem(pkg, beforeKey);
    if (isShortcut) tiles.moveAppToDrawer(pkg, null);
  };

  if (target.startsWith('member:')) {
    // On a tile of an open folder: it takes that place (reordering, or joining from outside).
    const beforeKey = target.slice('member:'.length);
    const folder = folderOf(pinned.items, beforeKey);
    if (beforeKey === pkg || isFolder || !folder) return;
    pinned.addToFolder(folder.id, pkg, beforeKey);
    if (isShortcut) tiles.moveAppToDrawer(pkg, null);
  } else if (target.startsWith('folder:')) {
    const folderId = target.slice('folder:'.length);
    if (target === pkg) return;
    // A folder dropped on a folder moves along the shelf; anything else goes inside.
    if (isFolder) ontoShelf(target);
    else {
      pinned.addToFolder(folderId, pkg);
      if (isShortcut) tiles.moveAppToDrawer(pkg, null);
    }
  } else if (target.startsWith('cell:')) {
    // Only the first ':' splits: a shortcut's key (`sc:<package>/<id>`) has its own.
    const rest = target.slice('cell:'.length);
    const colon = rest.indexOf(':');
    const drawerId = rest.slice(0, colon);
    const beforePkg = rest.slice(colon + 1);
    if (beforePkg !== pkg) intoDrawer(drawerId, beforePkg);
  } else if (target.startsWith('add:')) {
    intoDrawer(target.slice('add:'.length), null);
  } else if (target.startsWith('drawer:')) {
    const drawerId = target.slice('drawer:'.length);
    if (source.kind !== 'drawer' || source.drawerId !== drawerId) intoDrawer(drawerId, null);
    else return;
  } else if (target.startsWith('pinned:')) {
    const beforeKey = target.slice('pinned:'.length);
    if (beforeKey === pkg) return;
    ontoShelf(beforeKey);
  } else if (target === 'zone:pin') {
    if (wasPinned) return;
    ontoShelf(null);
  } else if (target === 'zone:unpin') {
    if (isFolder) pinned.ungroupFolder(pkg.slice('folder:'.length));
    else if (isShortcut) {
      const ref = useShortcutRefsStore.getState().refs[pkg];
      if (ref) removeShortcutTile(ref);
    } else pinned.unpinTarget({ kind: 'app', packageName: pkg });
  } else if (target === 'zone:remove') {
    // Out of its drawer. A shortcut has to live somewhere: it goes back to the shelf.
    if (isShortcut) ontoShelf(null);
    else tiles.moveAppToDrawer(pkg, null);
  } else if (target === 'zone:uninstall') {
    if (isShortcut || isFolder) return;
    if (uninstallWebApp(pkg)) return;
    void IntentLauncher.startActivityAsync('android.intent.action.UNINSTALL_PACKAGE', { data: `package:${pkg}` }).catch(() => {});
  } else {
    return;
  }
  haptics.align();
  // Landed in a drawer or the pinned row: it settles with a little dip.
  if (!target.startsWith('zone:') || target === 'zone:pin') bounce(`app:${pkg}`);
}
