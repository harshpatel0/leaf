import { Download } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

import { IconButton } from '../../parts/IconButton';
import { KINDS, kindOf } from '../../parts/kinds';
import { sizeText } from '../../parts/size';

import type { Placed } from './store';

const day = (time: number) => new Date(time).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });

/** A file in a narrow list: what it is, and copying it. */
export function FileRow({ file, onCopy }: { file: Placed; onCopy: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { Icon, colour } = KINDS[kindOf(file)];
  return (
    <View style={styles.row}>
      <Icon size={20} color={colour} />
      <View style={styles.fill}>
        <Text numberOfLines={1} style={[styles.name, { color: colors.text, fontFamily: fonts.medium }]}>{file.name}</Text>
        <Text numberOfLines={1} style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.regular }]}>{`${sizeText(file.size)} · ${day(file.time)}`}</Text>
      </View>
      <IconButton Icon={Download} label={`Copy ${file.name} to this computer`} onPress={onCopy} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 8, paddingVertical: 6 },
  fill: { flex: 1, minWidth: 0 },
  name: { fontSize: 14 },
  detail: { fontSize: 12 },
});
