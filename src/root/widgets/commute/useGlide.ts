import { useEffect, useRef, useState } from 'react';

import type { XY } from '@/root/widgets/commute/railGeometry';

/** How often the commute maps recompute where everything is (ms). A glide lasts this long, so the dots never stop between ticks. */
export const MAP_TICK_MS = 5000;
/** A correction bigger than this (metres: a live fix disagreeing with the timetable) is closed up quickly, not crawled over. */
const JUMP_M = 150;
const JUMP_GLIDE_MS = 1100;
/** Redraws per second while gliding. */
const FRAME_MS = 40;

const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);

/**
 * Smooths movement on a map. `targets` is where each id should be right now (changes every tick or new
 * fix); what comes back is where to draw it: sliding from where it was showing to the new spot, evenly over
 * a tick so it looks like steady travel, or quickly (eased) when it has to jump a long way to be corrected.
 * New ids appear in place; ids that stop being targets are simply not read by the caller.
 */
export function useGlide(targets: Record<string, XY>): Record<string, XY> {
  const [shown, setShown] = useState<Record<string, XY>>(targets);
  const run = useRef({ shown: targets });
  const signature = Object.keys(targets)
    .sort()
    .map((id) => `${id}:${targets[id][0].toFixed(1)},${targets[id][1].toFixed(1)}`)
    .join('|');

  useEffect(() => {
    const from: Record<string, XY> = { ...run.current.shown };
    let farthest = 0;
    for (const id of Object.keys(targets)) {
      const was = from[id];
      if (!was) from[id] = targets[id];
      else farthest = Math.max(farthest, Math.hypot(targets[id][0] - was[0], targets[id][1] - was[1]));
    }
    const jump = farthest > JUMP_M;
    const duration = jump ? JUMP_GLIDE_MS : MAP_TICK_MS;
    let start: number | null = null;
    let last = 0;
    let frame = 0;
    const step = (t: number) => {
      if (start === null) start = t;
      const raw = Math.min(1, (t - start) / duration);
      const p = jump ? easeOut(raw) : raw;
      const next: Record<string, XY> = {};
      for (const id of Object.keys(targets)) {
        const a = from[id];
        const b = targets[id];
        next[id] = [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p];
      }
      run.current.shown = next;
      if (raw === 1 || t - last >= FRAME_MS) {
        last = t;
        setShown(next);
      }
      if (raw < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // The targets change exactly when the signature does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return shown;
}
