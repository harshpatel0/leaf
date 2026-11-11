import { StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

/** Under this, "Now". */
const NOW_MS = 45_000;
/** This close, the figures light up in the accent. */
const SOON_MS = 2 * 60_000;

/** Text as boxed figures, each character on its own split tile (":" bare, a space or dash a gap). Shared by the Commute times and At a Glance codes. */
export function BoxedFigures({ text, ink, size = 'regular' }: { text: string; ink?: string; size?: 'regular' | 'small' }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const small = size === 'small';
  const digit = small ? styles.digitSmall : styles.digit;
  const color = ink ?? colors.text;
  return (
    <>
      {[...text].map((ch, i) =>
        ch === ':' ? (
          <Text key={i} style={[digit, styles.colon, { color, fontFamily: fonts.heavy }]}>
            :
          </Text>
        ) : /[\s-]/.test(ch) ? (
          <View key={i} style={{ width: small ? 5 : 8 }} />
        ) : (
          <Surface key={i} material="inset" radius={small ? 5 : 7} style={small ? styles.boxSmall : styles.box}>
            <Text style={[digit, { color, fontFamily: fonts.heavy }]}>{ch}</Text>
            {/* The board's split line. */}
            <View pointerEvents="none" style={[styles.split, { backgroundColor: colors.backgroundSolid + '66' }]} />
          </Surface>
        ),
      )}
    </>
  );
}

/**
 * How long until a departure, as boxed figures - each digit on its own tile,
 * split across the middle like a station board: "4 min", or the clock time
 * once it's an hour or more away. `approx` puts a ~ in front (bus times from
 * the timetable, not tracked).
 */
export function BoxedTime({ at, now, approx = false, size = 'regular' }: { at: number; now: number; approx?: boolean; size?: 'regular' | 'small' }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const left = at - now;
  const soon = left < SOON_MS;
  const ink = soon ? colors.accent : colors.text;
  const small = size === 'small';
  const box = small ? styles.boxSmall : styles.box;
  const digit = small ? styles.digitSmall : styles.digit;

  let figures: string;
  let unit: string | null = null;
  if (left < NOW_MS) {
    figures = 'NOW';
  } else if (left < 60 * 60_000) {
    figures = String(Math.ceil(left / 60_000));
    unit = 'min';
  } else {
    const date = new Date(at);
    figures = `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  return (
    <View style={styles.row}>
      {approx ? <Text style={[small ? styles.tildeSmall : styles.tilde, { color: colors.textMuted, fontFamily: fonts.bold }]}>~</Text> : null}
      {figures === 'NOW' ? (
        <Surface material={soon ? 'accent' : 'inset'} radius={small ? 5 : 7} style={[box, styles.wide]}>
          <Text style={[digit, styles.nowText, { color: soon ? colors.accentInk : colors.text, fontFamily: fonts.heavy }]}>NOW</Text>
        </Surface>
      ) : (
        <BoxedFigures text={figures} ink={ink} size={size} />
      )}
      {unit ? <Text style={[small ? styles.unitSmall : styles.unit, { color: colors.textMuted, fontFamily: fonts.medium }]}>{unit}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  box: {
    width: 22,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxSmall: {
    width: 15,
    height: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wide: {
    width: undefined,
    paddingHorizontal: 7,
  },
  digit: {
    fontSize: 19,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  digitSmall: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  nowText: {
    letterSpacing: 1,
  },
  colon: {
    marginHorizontal: -1,
  },
  split: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: StyleSheet.hairlineWidth * 2,
  },
  tilde: {
    fontSize: 18,
    marginRight: 1,
  },
  tildeSmall: {
    fontSize: 13,
  },
  unit: {
    fontSize: 12,
    marginLeft: 3,
  },
  unitSmall: {
    fontSize: 11,
    marginLeft: 2,
  },
});
