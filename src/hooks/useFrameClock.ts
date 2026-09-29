import { useEffect, useState } from 'react';

/**
 * A fast clock (~20 fps) for things that show hundredths — a running
 * stopwatch. Only ticks while `active`; returns 0 until the first tick.
 */
export function useFrameClock(active: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 50);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [active]);
  return now;
}
