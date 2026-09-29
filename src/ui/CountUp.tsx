import { useEffect, useRef, useState } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';

const DURATION_MS = 650;

/**
 * A whole number that counts to its value — from 0 when it first appears,
 * from the old value when it changes (e.g. a weather refresh) — easing out,
 * then sits still.
 */
export function CountUp({ value, style }: { value: number; style?: StyleProp<TextStyle> }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    let frame = 0;
    const began = Date.now();
    const step = () => {
      const t = Math.min(1, (Date.now() - began) / DURATION_MS);
      const eased = 1 - (1 - t) ** 3;
      const next = Math.round(start + (value - start) * eased);
      setShown(next);
      from.current = next;
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <Text style={style}>{shown}</Text>;
}
