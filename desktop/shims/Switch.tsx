import type { SwitchProps } from 'react-native';
import { StyleSheet, View } from 'react-native';
import { unstable_createElement as element } from 'react-native-web';

const WIDTH = 44;
const HEIGHT = 24;
const KNOB = 18;
const PAD = (HEIGHT - KNOB) / 2;

/**
 * React Native's own for a browser makes the knob teal while it's on, whatever `thumbColor` says, and larger than its track, where a
 * dark one can't be seen on a dark panel. This one has it inside. What you press is a real checkbox, for the keys and screen readers.
 */
export default function Switch({ value = false, disabled = false, onValueChange, thumbColor, trackColor, accessibilityLabel, style, testID }: SwitchProps) {
  const track = (value ? trackColor?.true : trackColor?.false) ?? '#8886';
  return (
    <View testID={testID} style={[styles.track, { backgroundColor: track, opacity: disabled ? 0.5 : 1 }, style]}>
      <View style={[styles.knob, { backgroundColor: thumbColor ?? '#fafafa', transform: [{ translateX: value ? WIDTH - KNOB - PAD * 2 : 0 }] }]} />
      {element('input', {
        type: 'checkbox',
        role: 'switch',
        checked: value,
        disabled,
        'aria-label': accessibilityLabel,
        onChange: (event: { target: HTMLInputElement }) => void onValueChange?.(event.target.checked),
        style: [styles.press, { cursor: disabled ? 'auto' : 'pointer' }],
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { width: WIDTH, height: HEIGHT, borderRadius: HEIGHT / 2, padding: PAD, flexShrink: 0, transitionProperty: 'background-color', transitionDuration: '150ms' } as object,
  knob: { width: KNOB, height: KNOB, borderRadius: KNOB / 2, transitionProperty: 'transform, background-color', transitionDuration: '150ms' } as object,
  press: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', margin: 0, opacity: 0 } as object,
});
