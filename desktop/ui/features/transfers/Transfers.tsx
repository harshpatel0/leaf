import { StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { Surface } from '@/ui/Surface';

import { host, type Transfer } from '../../link/host';
import { Button } from '../../parts/Button';
import { Moving } from '../../parts/Moving';
import { useInset } from '../../parts/Plate';
import { sizeText } from '../../parts/size';
import { Body, Faint, Title } from '../../parts/Words';

import { clearFinished, isGoing, useTransfers } from '.';
import { useOnClipboard } from './take';

/** Shown one by one. The rest are only counted. */
const FEW = 4;

export function Transfers() {
  const { list } = useTransfers();
  if (list.length === 0) return null;
  // What's under way is of more interest than what's done.
  const shown = [...list.filter(isGoing), ...list.filter((t) => !isGoing(t))];
  const going = list.filter(isGoing).length;
  return (
    <Moving way="rise" style={styles.at}>
      <Surface material="sheet" radius={26} style={styles.card}>
        <View style={styles.row}>
          <View style={styles.fill}>
            <Title>{going > 0 ? `Copying ${going} ${going === 1 ? 'file' : 'files'}` : 'Files'}</Title>
          </View>
          {going < list.length ? <Button label="Clear" onPress={clearFinished} /> : null}
        </View>
        {shown.slice(0, FEW).map((t) => <Item key={t.id} transfer={t} />)}
        {shown.length > FEW ? <Faint>{`And ${shown.length - FEW} more`}</Faint> : null}
      </Surface>
    </Moving>
  );
}

function describe({ state, toPhone, bytes, size, message }: Transfer, onClipboard: boolean): string {
  switch (state) {
    case 'waiting':
      return 'Waiting';
    case 'moving':
      return `${toPhone ? 'To your phone' : 'To this computer'}, ${sizeText(bytes)} of ${sizeText(size)}`;
    case 'done':
      return onClipboard ? 'Saved to your clipboard' : toPhone ? `On your phone, ${sizeText(size)}` : sizeText(size);
    default:
      return `${message ?? 'That didn’t work'}.`;
  }
}

function Item({ transfer: t }: { transfer: Transfer }) {
  const colors = useColors();
  const inset = useInset();
  const onClipboard = useOnClipboard(({ ids }) => ids.includes(t.id));
  return (
    <View style={styles.row}>
      <View style={styles.fill}>
        <Body>{t.name || 'A file from your phone'}</Body>
        <Faint>{describe(t, onClipboard)}</Faint>
        {t.state === 'moving' ? (
          <View style={[styles.track, { backgroundColor: inset }]}>
            <View {...grows} style={[styles.bar, { backgroundColor: colors.accent, width: `${t.size > 0 ? (t.bytes / t.size) * 100 : 100}%` }]} />
          </View>
        ) : null}
      </View>
      {isGoing(t) ? <Button label="Stop" onPress={() => void host.call('stop_file', { id: t.id })} /> : null}
      {t.state === 'done' && !t.toPhone && !onClipboard ? <Button label="Open folder" onPress={() => void host.call('show_file', { id: t.id })} /> : null}
    </View>
  );
}

/** Smoothly (motion.ts). */
const grows = { dataSet: { grows: '' } } as object;

const styles = StyleSheet.create({
  at: { position: 'absolute', right: 24, bottom: 88, width: 360, maxWidth: '90%' },
  card: { padding: 18, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fill: { flex: 1, gap: 2 },
  track: { height: 4, borderRadius: 2, marginTop: 6, overflow: 'hidden' },
  bar: { height: 4, borderRadius: 2 },
});
