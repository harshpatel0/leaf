import { useEffect } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { create } from 'zustand';

import { Sheet } from '@/ui/Sheet';

import { FEATURES } from './features';
import { isShut, useGuard } from './link/guard';

const useOpen = create<{ open: boolean }>()(() => ({ open: false }));

export const openSettings = (): void => useOpen.setState({ open: true });
const close = () => useOpen.setState({ open: false });

/** LeafDesk's own settings, on this computer. What a computer may do is chosen on the phone. Each feature brings its part. */
export function Settings() {
  const { open } = useOpen();
  const locked = useGuard((guard) => isShut('app', guard));
  // It doesn't come back by itself once it's unlocked.
  useEffect(() => {
    if (locked) close();
  }, [locked]);
  return (
    <Sheet visible={open && !locked} onClose={close} title="LeafDesk settings">
      <ScrollView contentContainerStyle={styles.list}>{FEATURES.map(({ name, Settings: Part }) => (Part ? <Part key={name} /> : null))}</ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({ list: { padding: 20, paddingTop: 4, gap: 28 } });
