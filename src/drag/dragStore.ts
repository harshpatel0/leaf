import type { View } from 'react-native';
import { makeMutable } from 'react-native-reanimated';
import { create } from 'zustand';

/** Where a dragged app came from. */
export type DragSource = { kind: 'drawer'; drawerId: string } | { kind: 'pinned' } | { kind: 'list' };

export interface DragItem {
  pkg: string;
  label: string;
  iconUri: string | null;
  source: DragSource;
  /** Size of the tile, so the floating copy matches it. */
  width: number;
  height: number;
  /** Where the finger held the tile, from its top-left — keeps the copy under the finger. */
  grabX: number;
  grabY: number;
}

interface DragState {
  /** A tile is being held (its sheet opened) — page swipes stand aside. */
  holding: boolean;
  /** A tile is being dragged. */
  drag: DragItem | null;
  /** The drop target under the finger. */
  hover: string | null;
}

export const useDragStore = create<DragState>()(() => ({ holding: false, drag: null, hover: null }));

/** Drop targets, measured on screen. Priority: zones (2) beat tiles (1) beat drawers (0). */
export interface DropRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  priority: number;
}

/** The finger, in window coordinates — read by the floating tile on the UI thread. */
export const dragX = makeMutable(0);
export const dragY = makeMutable(0);
export const dropRects = makeMutable<DropRect[]>([]);

const targets = new Map<string, { view: View; priority: number }>();

/** Registers a view as a drop target (null unregisters). Ids: `cell:<drawer>:<pkg>`, `drawer:<id>`, `pinned:<pkg>`, `zone:<name>`. */
export function registerDropTarget(id: string, view: View | null, priority: number) {
  if (view) targets.set(id, { view, priority });
  else targets.delete(id);
}

/** Measures every registered target where it is on screen right now. */
export async function measureDropTargets(): Promise<void> {
  const rects = await Promise.all(
    [...targets.entries()].map(
      ([id, { view, priority }]) =>
        new Promise<DropRect | null>((resolve) => {
          try {
            view.measureInWindow((x, y, w, h) => resolve(w > 0 && h > 0 ? { id, x, y, w, h, priority } : null));
          } catch {
            resolve(null);
          }
        }),
    ),
  );
  dropRects.value = rects.filter((r): r is DropRect => r !== null);
}

/** The target under a point: highest priority, then the smallest (most specific). */
export function hitTest(x: number, y: number): string | null {
  'worklet';
  const rects = dropRects.value;
  let best: string | null = null;
  let bestPriority = -1;
  let bestArea = Infinity;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) continue;
    const area = r.w * r.h;
    if (r.priority > bestPriority || (r.priority === bestPriority && area < bestArea)) {
      best = r.id;
      bestPriority = r.priority;
      bestArea = area;
    }
  }
  return best;
}
