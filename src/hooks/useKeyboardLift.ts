import { useEffect } from 'react';
import { Keyboard } from 'react-native';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { useDerivedValue, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { useOnReturn } from '@/hooks/useOnReturn';

/** Long enough for a keyboard on its way out to be gone. */
const SETTLE_MS = 400;

/**
 * How far up the keyboard reaches (0 when it's away), animated with it. The last step of it closing can be lost, if you leave Leaf with
 * it up say, and its height then stays as it was: a sheet would float over a keyboard that isn't there. So while Android says there's no
 * keyboard, a height that isn't moving counts for nothing, until it next moves.
 */
export function useKeyboardLift(open: boolean): SharedValue<number> {
  const { height } = useReanimatedKeyboardAnimation();
  const stale = useSharedValue<number | null>(null);

  const check = () => {
    if (!Keyboard.isVisible()) stale.value = height.value;
  };
  useEffect(() => {
    if (!open) return;
    const now = () => {
      if (!Keyboard.isVisible()) stale.value = height.value;
    };
    now();
    let later: ReturnType<typeof setTimeout> | undefined;
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      clearTimeout(later);
      later = setTimeout(now, SETTLE_MS);
    });
    return () => {
      clearTimeout(later);
      hidden.remove();
    };
  }, [open, height, stale]);
  useOnReturn(check);

  return useDerivedValue(() => (height.value === stale.value ? 0 : Math.max(0, -height.value)));
}
