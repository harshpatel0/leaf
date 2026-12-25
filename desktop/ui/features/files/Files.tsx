import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { DeskFile } from '@/desk/format';
import { Surface } from '@/ui/Surface';

import { Button } from '../../parts/Button';
import { sizeText } from '../../parts/size';
import { Trouble } from '../../parts/Trouble';
import { Body, Faint, Title } from '../../parts/Words';
import { getFile, sendFiles } from '../transfers';

import { openFolder, useFiles } from '.';

export function Files() {
  const { path, items, more, problem } = useFiles();
  useEffect(() => {
    const now = useFiles.getState();
    if (!now.items) void openFolder(now.path);
  }, []);

  const names = path.split('/').filter(Boolean);
  return (
    <Surface material="card" radius={26} style={styles.card}>
      <Title>{names.at(-1) ?? 'Your phone'}</Title>
      <View style={styles.row}>
        {names.length > 0 ? <Button label={`Back to ${names.at(-2) ?? 'your phone'}`} onPress={() => void openFolder(names.slice(0, -1).join('/'))} /> : null}
        <Button label={path ? 'Send files here' : 'Send files to Download'} main onPress={() => sendFiles('chosen', path || undefined)} />
      </View>
      <Faint>You can also drop files on this window.</Faint>
      {problem ? <Trouble message={problem} onRetry={() => void openFolder(path)} /> : items === null ? <Faint>Loading…</Faint> : null}
      {items?.length === 0 ? <Faint>Nothing here.</Faint> : null}
      <View>{items?.map((item) => <Item key={item.name} item={item} path={path ? `${path}/${item.name}` : item.name} />)}</View>
      {more ? <Faint>There’s more here than LeafDesk can list.</Faint> : null}
    </Surface>
  );
}

const day = (time: number) => new Date(time).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });

function Item({ item, path }: { item: DeskFile; path: string }) {
  if (item.folder) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.name}`} onPress={() => void openFolder(path)} style={styles.item}>
        <Title>{item.name}</Title>
      </Pressable>
    );
  }
  return (
    <View style={styles.item}>
      <View style={styles.fill}>
        <Body>{item.name}</Body>
        <Faint>{`${sizeText(item.size)} · ${day(item.time)}`}</Faint>
      </View>
      <Button label="Copy" onPress={() => getFile({ path })} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fill: { flex: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 4 },
});
