import { StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

import { IconButton } from '../../parts/IconButton';
import { KINDS, kindOf } from '../../parts/kinds';
import { sizeText } from '../../parts/size';
import { usePrefs } from '../../link/prefs';
import { take, WAYS } from '../transfers/take';

import { dragging } from '../transfers/drag';
import { mouse } from '../../parts/mouse';

import { carry } from './change';
import type { Placed } from './store';
import { GAP } from '@/utils/gap';

const day = (time: number) => new Date(time).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });

/** A file in a narrow list: what it is, and bringing it here. */
export function FileRow({ file }: { file: Placed }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const way = WAYS[usePrefs((state) => state.taking)];
  const { Icon, colour } = KINDS[kindOf(file)];
  return (
    <View {...mouse({ onPointerDown: dragging(() => carry([file])) })} style={styles.row}>
      <Icon size={20} color={colour} />
      <View style={styles.fill}>
        <Text numberOfLines={1} style={[styles.name, { color: colors.text, fontFamily: fonts.medium }]}>{file.name}</Text>
        <Text numberOfLines={1} style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.regular }]}>{`${sizeText(file.size)}${GAP}${day(file.time)}`}</Text>
      </View>
      <IconButton Icon={way.Icon} label={`${way.label} ${file.name}`} onPress={() => void take([{ path: file.path }])} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 8, paddingVertical: 8, userSelect: 'none' },
  fill: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 14 },
  detail: { fontSize: 12 },
});
