import { useEffect, useRef, useState } from 'react';

/** Tiles mounted at once when a drawer opens, then per frame after that. */
const FIRST_BATCH = 15;
const NEXT_BATCH = 10;

/** How many of `total` to mount: grows batch by batch, a frame apart, while `active`. */
export function useProgressiveCount(total: number, active: boolean): number {
  const [count, setCount] = useState(() => (active ? Math.min(total, FIRST_BATCH) : 0));
  const countRef = useRef(count);
  const wasActive = useRef(active);
  useEffect(() => {
    countRef.current = count;
  }, [count]);
  useEffect(() => {
    const freshOpen = active && !wasActive.current;
    wasActive.current = active;
    // Closing: keep what's mounted so the grid folds away intact.
    if (!active) return;
    // A fresh open batches again from the start; already open and the list just changed
    // (an app added or dropped in): carry on, never unmount tiles that are showing.
    let shown = freshOpen ? Math.min(total, FIRST_BATCH) : Math.min(total, Math.max(FIRST_BATCH, countRef.current));
    setCount(shown);
    let frame = 0;
    const step = () => {
      if (shown >= total) return;
      shown = Math.min(total, shown + NEXT_BATCH);
      setCount(shown);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [total, active]);
  return count;
}
