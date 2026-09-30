import { useEffect } from 'react';
import { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { create } from 'zustand';

/** How far a landing pushes the target down before it springs back. */
const DIP = 5;
/** A tile that mounts this soon after its landing (it just moved drawers) still bounces; later remounts don't. */
const FRESH_MS = 800;

interface BounceState {
  /** When something last landed on each key: `app:<pkg>` or `leaf`. */
  landedAt: Record<string, number>;
}

const useBounceStore = create<BounceState>()(() => ({ landedAt: {} }));

/** Something just landed on `key` - it dips down and springs back. */
export function bounce(key: string) {
  useBounceStore.setState((state) => ({ landedAt: { ...state.landedAt, [key]: Date.now() } }));
}

/** An animated style that dips downward whenever `bounce(key)` is called. */
export function useBounceStyle(key: string) {
  const landedAt = useBounceStore((state) => state.landedAt[key] ?? 0);
  const dip = useSharedValue(0);
  useEffect(() => {
    if (!landedAt || Date.now() - landedAt > FRESH_MS) return;
    dip.value = withSequence(withTiming(DIP, { duration: 90 }), withSpring(0, { damping: 9, stiffness: 260, mass: 0.6 }));
  }, [landedAt, dip]);
  return useAnimatedStyle(() => ({ transform: [{ translateY: dip.value }] }));
}
