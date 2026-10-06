import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/**
 * Runs `fn` when Leaf comes back to the front - and again a moment later, because a write to the UI
 * thread right at the return can be lost while it is still waking (animated values left at their
 * start, so tiles stay invisible). `fn` must be safe to run more than once.
 */
export function useOnReturn(fn: () => void): void {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    let retries: ReturnType<typeof setTimeout>[] = [];
    const sub = AppState.addEventListener('change', (state) => {
      retries.forEach(clearTimeout);
      retries = [];
      if (state !== 'active') return;
      latest.current();
      retries = [setTimeout(() => latest.current(), 120), setTimeout(() => latest.current(), 450)];
    });
    return () => {
      retries.forEach(clearTimeout);
      sub.remove();
    };
  }, []);
}
