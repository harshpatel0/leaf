import { StyleSheet, View } from 'react-native';

import { unlock } from '../link/guard';
import type { Area } from '../link/host';

import { Button } from './Button';
import { Faint, Title } from './Words';

/** In place of something that's locked. */
export function Locked({ area, title, onOpen }: { area: Area; title: string; onOpen?: () => void }) {
  return (
    <View style={styles.all}>
      <Title>{title}</Title>
      <Faint>Locked with Windows Hello.</Faint>
      <Button main label="Unlock" onPress={() => void unlock(area).then((yes) => yes && onOpen?.())} />
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: 12, alignItems: 'flex-start' } });
