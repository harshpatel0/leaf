import * as IntentLauncher from 'expo-intent-launcher';

import { PageId } from '@/consts/pages';
import { useAppSheetStore } from '@/data/appSheetStore';
import { isAppPinned, usePinnedStore } from '@/data/pinnedStore';
import { findDrawerOf, useTilesStore } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';
import { measureDropTargets, useDragStore, type DragItem } from '@/drag/dragStore';
import { bounce } from '@/launch/bounce';
import { haptics } from '@/utils/haptics';

/** Hovering a closed drawer's name this long opens it, so you can drop at a spot inside. */
const OPEN_DRAWER_HOVER_MS = 550;
/** Targets move while dragging (pages slide, drawers open): re-measure this often. */
const MEASURE_EVERY_MS = 250;

let measureTimer: ReturnType<typeof setInterval> | null = null;
let hoverTimer: ReturnType<typeof setTimeout> | null = null;

/** Held long enough: the app's sheet opens. Moving on from here starts a drag instead. */
export function onTileHeld(pkg: string, label: string) {
  haptics.select();
  useDragStore.setState({ holding: true });
  useAppSheetStore.getState().open({ packageName: pkg, label });
}

/** Released (or cancelled) — page swipes come back. */
export function onTileReleased() {
  useDragStore.setState({ holding: false });
}

/** The finger moved off after the hold: put the sheet down and drag, from the Drawer page over to Tiles. */
export function beginDrag(item: DragItem) {
  useAppSheetStore.getState().close();
  useDragStore.setState({ drag: item, hover: null });
  haptics.tick();
  if (useUiStore.getState().currentPage !== PageId.Tiles) useUiStore.getState().setCurrentPage(PageId.Tiles);
  void measureDropTargets();
  if (measureTimer) clearInterval(measureTimer);
  measureTimer = setInterval(() => void measureDropTargets(), MEASURE_EVERY_MS);
}

export function setDragHover(id: string | null) {
  useDragStore.setState({ hover: id });
  if (hoverTimer) clearTimeout(hoverTimer);
  hoverTimer = null;
  if (id) haptics.tick();
  if (id?.startsWith('drawer:')) {
    const drawerId = id.slice('drawer:'.length);
    hoverTimer = setTimeout(() => {
      const tiles = useTilesStore.getState();
      if (!tiles.openDrawerIds.includes(drawerId)) {
        tiles.toggleDrawer(drawerId);
        haptics.select();
      }
    }, OPEN_DRAWER_HOVER_MS);
  }
}

function stop() {
  if (measureTimer) clearInterval(measureTimer);
  if (hoverTimer) clearTimeout(hoverTimer);
  measureTimer = null;
  hoverTimer = null;
  useDragStore.setState({ drag: null, hover: null, holding: false });
}

/** Let go over `target` (or nothing, which leaves everything as it was). */
export function finishDrag(target: string | null) {
  const item = useDragStore.getState().drag;
  stop();
  if (!item || !target) return;
  const { pkg, source } = item;
  const tiles = useTilesStore.getState();
  const pinned = usePinnedStore.getState();
  const wasPinned = isAppPinned(pinned.items, pkg);

  // Into a drawer (at a tile, its + or its name). From the pinned row it's a
  // move: it leaves the pins.
  const intoDrawer = (drawerId: string, beforePkg: string | null) => {
    const from = findDrawerOf(tiles.drawers, pkg)?.id ?? null;
    if (from !== drawerId) tiles.moveAppToDrawer(pkg, drawerId);
    if (beforePkg) {
      const list = useTilesStore.getState().drawers.find((d) => d.id === drawerId)?.packageNames ?? [];
      const at = list.indexOf(beforePkg);
      if (at >= 0) useTilesStore.getState().moveAppToIndex(drawerId, pkg, at);
    }
    if (source.kind === 'pinned') pinned.unpinTarget({ kind: 'app', packageName: pkg });
  };

  if (target.startsWith('cell:')) {
    const [, drawerId, beforePkg] = target.split(':');
    if (beforePkg !== pkg) intoDrawer(drawerId, beforePkg);
  } else if (target.startsWith('add:')) {
    intoDrawer(target.slice('add:'.length), null);
  } else if (target.startsWith('drawer:')) {
    const drawerId = target.slice('drawer:'.length);
    if (source.kind !== 'drawer' || source.drawerId !== drawerId) intoDrawer(drawerId, null);
    else return;
  } else if (target.startsWith('pinned:')) {
    const beforePkg = target.slice('pinned:'.length);
    if (beforePkg === pkg) return;
    pinned.placeApp(pkg, beforePkg);
  } else if (target === 'zone:pin') {
    if (wasPinned) return;
    pinned.placeApp(pkg, null);
  } else if (target === 'zone:unpin') {
    pinned.unpinTarget({ kind: 'app', packageName: pkg });
  } else if (target === 'zone:remove') {
    tiles.moveAppToDrawer(pkg, null);
  } else if (target === 'zone:uninstall') {
    void IntentLauncher.startActivityAsync('android.intent.action.UNINSTALL_PACKAGE', { data: `package:${pkg}` }).catch(() => {});
  } else {
    return;
  }
  haptics.confirm();
  // Landed in a drawer or the pinned row: it settles with a little dip.
  if (!target.startsWith('zone:') || target === 'zone:pin') bounce(`app:${pkg}`);
}
