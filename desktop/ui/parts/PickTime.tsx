import { useState } from 'react';
import { StyleSheet, unstable_createElement as element, View } from 'react-native-web';
import { create } from 'zustand';

import { useColors, useIsLightTheme } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

import { Button } from './Button';
import { box, Over } from './Moving';
import { Title } from './Words';

export interface Picking {
  value: Date;
  mode?: 'date' | 'time';
  minimumDate?: Date;
  maximumDate?: Date;
  onValueChange?: (event: object, date: Date) => void;
  onDismiss?: () => void;
}

const usePicking = create<{ asked: Picking | null }>()(() => ({ asked: null }));

/** What Leaf's cards ask Android's date and time dialogs for. */
export const pickTime = (asked: Picking | null): void => usePicking.setState({ asked });

const two = (n: number) => String(n).padStart(2, '0');
const dateText = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const timeText = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;

/** Mounted once, in App. */
export function PickTime() {
  const asked = usePicking((state) => state.asked);
  return asked ? <Dialog key={`${asked.mode} ${asked.value.getTime()}`} asked={asked} /> : null;
}

function Dialog({ asked }: { asked: Picking }) {
  const { value, mode = 'date', minimumDate, maximumDate } = asked;
  const colors = useColors();
  const fonts = useFontFamily();
  const light = useIsLightTheme();
  const [text, setText] = useState(() => (mode === 'date' ? dateText(value) : timeText(value)));

  const cancel = () => {
    pickTime(null);
    asked.onDismiss?.();
  };
  const choose = () => {
    const [a, b, c] = text.split(/[-:]/).map(Number);
    if (Number.isNaN(a) || Number.isNaN(b)) return;
    const picked = new Date(value);
    if (mode === 'date') picked.setFullYear(a, b - 1, c);
    else picked.setHours(a, b, 0, 0);
    // First, as what's asked may be the time next.
    pickTime(null);
    asked.onValueChange?.({}, picked);
  };

  return (
    <Over style={styles.over} scrim={<View style={[StyleSheet.absoluteFill, styles.scrim]} />}>
      <Surface material="sheet" radius={26} style={styles.box} aria-modal {...box}>
        <Title>{mode === 'date' ? 'Choose a date' : 'Choose a time'}</Title>
        {element('input', {
          type: mode,
          value: text,
          autoFocus: true,
          min: mode === 'date' && minimumDate ? dateText(minimumDate) : undefined,
          max: mode === 'date' && maximumDate ? dateText(maximumDate) : undefined,
          'aria-label': mode === 'date' ? 'Date' : 'Time',
          onChange: (event: { target: HTMLInputElement }) => setText(event.target.value),
          onKeyDown: (event: KeyboardEvent) => (event.key === 'Enter' ? choose() : event.key === 'Escape' ? cancel() : undefined),
          style: [styles.field, { colorScheme: light ? 'light' : 'dark', color: colors.text, backgroundColor: colors.surfaceElevated, fontFamily: fonts.medium }],
        })}
        <View style={styles.buttons}>
          <Button label="Cancel" onPress={cancel} />
          <Button label="Choose" main onPress={choose} />
        </View>
      </Surface>
    </Over>
  );
}

const styles = StyleSheet.create({
  over: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  scrim: { backgroundColor: '#0008' },
  box: { width: '100%', maxWidth: 340, padding: 22, gap: 16 },
  field: { height: 48, borderRadius: 16, borderWidth: 0, paddingHorizontal: 16, fontSize: 18 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
});
