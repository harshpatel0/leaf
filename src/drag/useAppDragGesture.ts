import { useEffect, useMemo } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import { runOnJS, useSharedValue } from 'react-native-reanimated';

import { usePagerGesture } from '@/context/PagerGestureContext';
import { beginDrag, finishDrag, onSheetItemHeld, onTileHeld, onTileReleased, setDragHover } from '@/drag/dragActions';
import { dragX, dragY, hitTest, type DragSource } from '@/drag/dragStore';

/** Hold this long: the app's sheet opens. */
const HOLD_MS = 350;
/** Wander this far during the hold and it's a scroll or swipe, not a hold. */
const HOLD_SLOP = 12;
/** After the hold, move this far and the sheet goes down and the drag begins. */
const DRAG_START = 16;

export interface AppDragOptions {
  pkg: string;
  label: string;
  iconUri: string | null;
  source: DragSource;
  /** The tile's size (the floating copy matches it). */
  width: number;
  height: number;
  /** Inset of the tile inside the gesture's view (the cell's padding). */
  inset?: number;
  /**
   * Set for a row inside an open sheet: the hold doesn't open a sheet (it's already open), `onHold`
   * runs instead, and the lifted tile is centred on the finger (the row is much wider than a tile).
   */
  fromSheet?: () => void;
}

/**
 * One gesture for every app tile (drawers, pinned row, Drawer page):
 * hold → the app's sheet (shortcuts and settings); keep holding and move →
 * the sheet goes down and the tile lifts off to be dropped on another spot,
 * another drawer, the pin zone, or Uninstall / Remove / Unpin at the top.
 */
export function useAppDragGesture({ pkg, label, iconUri, source, width, height, inset = 0, fromSheet }: AppDragOptions) {
  const pager = usePagerGesture();
  const armed = useSharedValue(false);
  const dragging = useSharedValue(false);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const grabX = useSharedValue(0);
  const grabY = useSharedValue(0);
  const hover = useSharedValue<string | null>(null);
  const sourceKey = source.kind === 'drawer' ? `drawer:${source.drawerId}` : source.kind;

  // A tile that goes away mid-hold or mid-drag (its list recycles the cell, its page re-renders) never sends the gesture's
  // release, which would leave the list unscrollable, pages unswipeable and a ghost tile on screen. Put it away ourselves.
  useEffect(
    () => () => {
      if (dragging.value) finishDrag(null);
      else if (armed.value) onTileReleased();
    },
    [armed, dragging],
  );

  return useMemo(() => {
    const src: DragSource = sourceKey.startsWith('drawer:')
      ? { kind: 'drawer', drawerId: sourceKey.slice('drawer:'.length) }
      : (source as DragSource);
    const begin = (gx: number, gy: number) =>
      // Held by a row's text, off the tile itself (Metro's app list): the copy still sits under the finger.
      beginDrag({ pkg, label, iconUri, source: src, width, height, grabX: Math.min(width, gx), grabY: Math.min(height, gy) });

    const sheetRow = !!fromSheet;
    const held = () => {
      fromSheet?.();
      onSheetItemHeld();
    };
    let hold = Gesture.LongPress()
      .minDuration(HOLD_MS)
      .maxDistance(HOLD_SLOP)
      .onStart((e) => {
        armed.value = true;
        startX.value = e.absoluteX;
        startY.value = e.absoluteY;
        grabX.value = sheetRow ? width / 2 : e.x - inset;
        grabY.value = sheetRow ? height / 2 : e.y - inset;
        if (sheetRow) runOnJS(held)();
        else runOnJS(onTileHeld)(pkg, label);
      });
    // The pager waits while a tile is held, so a drag never flips pages under it.
    if (pager) hold = hold.blocksExternalGesture(pager);

    // Activates on the first move after the hold (so the list can't start
    // scrolling under the finger); the drag itself starts past DRAG_START.
    const move = Gesture.Pan()
      .manualActivation(true)
      .onTouchesMove((_e, state) => {
        if (armed.value) state.activate();
      })
      .onUpdate((e) => {
        if (!dragging.value) {
          const dx = e.absoluteX - startX.value;
          const dy = e.absoluteY - startY.value;
          if (dx * dx + dy * dy < DRAG_START * DRAG_START) return;
          dragging.value = true;
          runOnJS(begin)(grabX.value, grabY.value);
        }
        dragX.value = e.absoluteX;
        dragY.value = e.absoluteY;
        const hit = hitTest(e.absoluteX, e.absoluteY);
        if (hit !== hover.value) {
          hover.value = hit;
          runOnJS(setDragHover)(hit);
        }
      })
      .onFinalize((_e, success) => {
        if (dragging.value) runOnJS(finishDrag)(success ? hover.value : null);
        else if (armed.value) runOnJS(onTileReleased)();
        armed.value = false;
        dragging.value = false;
        hover.value = null;
      });

    return Gesture.Simultaneous(hold, move);
    // `source` is folded into sourceKey so a new object each render doesn't rebuild the gesture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pkg, label, iconUri, sourceKey, width, height, inset, fromSheet, pager, armed, dragging, startX, startY, grabX, grabY, hover]);
}
