import { ArrowDown, ArrowUp, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

import { useDirect } from '../../link/direct';
import { useLink, way } from '../../link/link';
import { hint } from '../../parts/mouse';
import { Pill } from '../../parts/Pill';
import { sizeText } from '../../parts/size';

/** From these widths, the title bar has room for one of the two, and for both. */
const ONE = 1200;
const BOTH = 1360;

/** In the title bar: how fast things are moving over WiFi Direct right now. */
export function SpeedNow() {
  const speed = useDirect((direct) => direct.speed);
  const direct = useLink((link) => way(link) === 'direct');
  const { width } = useWindowDimensions();
  if (!speed || !direct || width < ONE) return null;
  const { down, up } = speed;
  const label = `WiFi Direct: ${sizeText(down)} a second from your phone, ${sizeText(up)} to it`;
  return (
    <Pill>
      <View {...hint(label)} accessible accessibilityLabel={label} style={styles.all}>
        {width >= BOTH || down >= up ? <One Icon={ArrowDown} bytes={down} /> : null}
        {width >= BOTH || up > down ? <One Icon={ArrowUp} bytes={up} /> : null}
      </View>
    </Pill>
  );
}

function One({ Icon, bytes }: { Icon: LucideIcon; bytes: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.one}>
      <Icon size={14} color={colors.accentText} />
      <Text numberOfLines={1} style={[styles.text, { color: colors.text, fontFamily: fonts.medium }]}>{`${sizeText(bytes)}/s`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  one: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  // It changes every second, and what's beside it shouldn't move.
  text: { fontSize: 13, minWidth: 58, fontVariant: ['tabular-nums'] },
});
