import type { View } from 'react-native';

/**
 * The parts of Tiles that handle touches themselves - drawers, the pinned cards and tiles. A swipe or tap the user has
 * given a job (Settings → Gestures) counts only where none of these are: anything else there keeps its own touches.
 */
const views = new Map<string, View>();

export function registerBusyArea(id: string, view: View | null): void {
  if (view) views.set(id, view);
  else views.delete(id);
}

/** Past this long without an answer from a view, the touch isn't counted as blank (better to do nothing than the wrong thing). */
const MEASURE_TIMEOUT_MS = 120;

/** Is the screen point (x, y) free of every registered area? Measured now, so it follows whatever has moved or opened. */
export async function isBlankSpot(x: number, y: number): Promise<boolean> {
  const measured = [...views.values()].map(
    (view) =>
      new Promise<[number, number, number, number] | null>((resolve) => {
        try {
          view.measureInWindow((left, top, w, h) => resolve(w > 0 && h > 0 ? [left, top, w, h] : null));
        } catch {
          resolve(null);
        }
      }),
  );
  const timeout = new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), MEASURE_TIMEOUT_MS));
  const rects = await Promise.race([Promise.all(measured), timeout]);
  if (rects === 'timeout') return false;
  return !rects.some((r) => r && x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]);
}
