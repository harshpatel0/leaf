import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { unlock } from '../link/guard';
import type { Area } from '../link/host';

import { Button } from './Button';
import { Faint, Title } from './Words';

/** In place of something that's locked. */
export function Locked({ area, title, onOpen }: { area: Area; title: string; onOpen?: () => void }) {
  const [asking, setAsking] = useState(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  // Windows Hello takes a moment to show, and one is enough.
  const ask = async () => {
    if (asking) return;
    setAsking(true);
    const yes = await unlock(area);
    if (here.current) setAsking(false);
    if (yes) onOpen?.();
  };
  return (
    <View style={styles.all}>
      <Title>{title}</Title>
      <Faint>Locked with Windows Hello.</Faint>
      <Button main label={asking ? 'Waiting for Windows Hello…' : 'Unlock'} onPress={() => void ask()} />
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: 12, alignItems: 'flex-start' } });
