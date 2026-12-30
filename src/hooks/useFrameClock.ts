import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * How often it ticks. Less on a computer, as LeafDesk's glass is drawn again each time. Not a round 100, or the last digit would
 * stand still.
 */
const EVERY_MS = Platform.OS === 'web' ? 130 : 50;

/**
 * A fast clock (~20 fps, ~8 on a computer) for things that show hundredths - a running
 * stopwatch. Only ticks while `active`; returns 0 until the first tick.
 */
export function useFrameClock(active: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [active]);
  return now;
}
