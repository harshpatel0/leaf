import { X } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

import { Button } from '../../parts/Button';
import { IconButton } from '../../parts/IconButton';
import { Panel } from '../../parts/Panel';
import { Faint } from '../../parts/Words';

import { forget, take, useCopied } from '.';

/** Enough to show what it is. */
const PREVIEW = 400;

/** Says that something copied on the phone is here now. */
export function FromPhone() {
  const { last } = useCopied();
  const colors = useColors();
  const fonts = useFontFamily();
  if (!last) return null;
  const time = new Date(last.at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
  return (
    <Panel title="Copied from your phone" action={<IconButton Icon={X} size={16} label="Hide what was copied" onPress={forget} />}>
      <Text numberOfLines={4} style={[styles.text, { color: colors.text, fontFamily: fonts.regular }]}>{last.text.trim().slice(0, PREVIEW)}</Text>
      <View style={styles.foot}>
        <View style={styles.fill}>
          <Faint>{last.taken ? `${time} · ready to paste` : 'This computer’s clipboard didn’t take it.'}</Faint>
        </View>
        <Button label="Copy again" onPress={() => void take(last.text, last.at)} />
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 14, lineHeight: 20 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fill: { flex: 1 },
});
