import { useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Send } from 'lucide-react-native';

import { useColors } from '@/hooks/useColors';
import { useOnReturn } from '@/hooks/useOnReturn';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Portal } from '@/ui/Portal';
import { Surface } from '@/ui/Surface';

/** Where the inline reply row sits in the window (measured), so the floating box can lift out of it and settle back into it. */
export interface ReplyOrigin {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MS = 260;
const EASE = Easing.out(Easing.cubic);
/** The box rests this far up from the bottom of the screen (a share of its height), or just over the keyboard when that is higher. */
const REST_FROM_BOTTOM = 0.25;
const KEYBOARD_GAP = 12;
const BOX_HEIGHT = 46;

/**
 * The reply box of an At a Glance chat, lifted out of its card while you type: the background darkens, and the box floats centred
 * about a quarter of the way up the screen (higher if the keyboard needs the room), absolutely positioned over everything.
 * It flies out of the card's own reply row, and when the keyboard goes away (or you tap outside, or go back) it settles
 * back into that row as the background clears. Sending leaves it up, ready for another message. The field is focused the moment it mounts, so you can type while it is still moving.
 */
export function ReplyBox({
  visible,
  origin,
  text,
  onChangeText,
  onSend,
  onClose,
  sent = false,
}: {
  visible: boolean;
  origin: ReplyOrigin | null;
  text: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onClose: () => void;
  /** The last one went: says so until you type again. */
  sent?: boolean;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { width: windowW, height: windowH } = useWindowDimensions();
  // Negative while the keyboard is up (its height, animated with it).
  const { height: keyboard } = useReanimatedKeyboardAnimation();
  const progress = useSharedValue(0);
  // Stays mounted through the closing animation.
  const [mounted, setMounted] = useState(visible);
  // Where it flew from, kept while it flies back (the card may have stopped reporting by then).
  const from = useRef<ReplyOrigin | null>(origin);
  if (visible && origin) from.current = origin;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = withTiming(1, { duration: MS, easing: EASE });
      return;
    }
    progress.value = withTiming(0, { duration: MS, easing: EASE }, (finished) => {
      if (finished) runOnJS(setMounted)(false);
    });
    // The animation's own callback can be lost (Leaf sent to the background mid-close), which would leave an invisible box and
    // scrim catching touches: a plain timer puts it away regardless.
    const t = setTimeout(() => setMounted(false), MS + 250);
    return () => clearTimeout(t);
  }, [visible, progress]);

  // Back from another app: a closed box is put away, an open one snapped fully in.
  useOnReturn(() => {
    if (visible) {
      progress.value = 1;
    } else {
      progress.value = 0;
      setMounted(false);
    }
  });

  // The keyboard going away (the back button hides it without blurring the field) puts the box away.
  useEffect(() => {
    if (!visible) return;
    const hide = Keyboard.addListener('keyboardDidHide', onClose);
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => {
      hide.remove();
      back.remove();
    };
  }, [visible, onClose]);

  const o = from.current;
  const targetW = windowW * 0.9;
  const targetLeft = (windowW - targetW) / 2;
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const boxStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const originBottom = o ? windowH - (o.y + o.height) : windowH * REST_FROM_BOTTOM;
    const targetBottom = Math.max(windowH * REST_FROM_BOTTOM, -keyboard.value + KEYBOARD_GAP);
    return {
      left: (o ? o.x : targetLeft) + (targetLeft - (o ? o.x : targetLeft)) * p,
      width: (o ? o.width : targetW) + (targetW - (o ? o.width : targetW)) * p,
      height: (o ? o.height : BOX_HEIGHT) + (BOX_HEIGHT - (o ? o.height : BOX_HEIGHT)) * p,
      bottom: originBottom + (targetBottom - originBottom) * p,
    };
  });

  if (!mounted) return null;

  return (
    <Portal>
      <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'box-none' : 'none'}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlayScrim }, scrimStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              Keyboard.dismiss();
              onClose();
            }}
          />
        </Animated.View>
        <Animated.View style={[styles.box, boxStyle]}>
          <Surface material="card" radius={BOX_HEIGHT / 2} style={styles.surface}>
            <TextInput
              autoFocus
              value={text}
              onChangeText={onChangeText}
              onSubmitEditing={onSend}
              // Stays ready for another message.
              submitBehavior="submit"
              returnKeyType="send"
              placeholder={sent ? 'Sent' : 'Reply'}
              placeholderTextColor={colors.textFaint}
              style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
            />
            <Pressable hitSlop={10} onPress={onSend}>
              <Send size={20} color={text.trim() ? colors.accent : colors.textFaint} />
            </Pressable>
          </Surface>
        </Animated.View>
      </View>
    </Portal>
  );
}

const styles = StyleSheet.create({
  box: { position: 'absolute' },
  surface: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  input: { flex: 1, fontSize: 15, padding: 0 },
});
