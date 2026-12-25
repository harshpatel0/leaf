import { ScrollView, StyleSheet } from 'react-native';
import { create } from 'zustand';

import { Sheet } from '@/ui/Sheet';

import { FEATURES } from './features';

const useOpen = create<{ open: boolean }>()(() => ({ open: false }));

export const openSettings = (): void => useOpen.setState({ open: true });
const close = () => useOpen.setState({ open: false });

/** LeafDesk's own settings, on this computer. What a computer may do is chosen on the phone. Each feature brings its part. */
export function Settings() {
  const { open } = useOpen();
  return (
    <Sheet visible={open} onClose={close} title="LeafDesk settings">
      <ScrollView contentContainerStyle={styles.list}>{FEATURES.map(({ name, Settings: Part }) => (Part ? <Part key={name} /> : null))}</ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({ list: { padding: 20, paddingTop: 4, gap: 28 } });
