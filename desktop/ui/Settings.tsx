import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { create } from 'zustand';

import { useCreditsStore } from '@/components/CreditsSheet';
import { Sheet } from '@/ui/Sheet';

import { FEATURES } from './features';
import { isShut, useGuard } from './link/guard';
import { Button } from './parts/Button';
import { Faint, Title } from './parts/Words';
import { useTour } from './tour/store';
import { openWhatsNew, VERSION } from './WhatsNew';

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
      <ScrollView contentContainerStyle={styles.list}>
        {FEATURES.map(({ name, Settings: Part }) => (Part ? <Part key={name} /> : null))}
        <About />
      </ScrollView>
    </Sheet>
  );
}

function About() {
  return (
    <View style={styles.about}>
      <Title>About LeafDesk</Title>
      <Faint>{`You have LeafDesk ${VERSION}.`}</Faint>
      <View style={styles.row}>
        <Button
          label="What’s new"
          onPress={() => {
            close();
            openWhatsNew();
          }}
        />
        <Button
          label="Take the tour"
          onPress={() => {
            close();
            useTour.setState({ open: true });
          }}
        />
        <Button
          label="Credits"
          onPress={() => {
            close();
            useCreditsStore.getState().setOpen(true);
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: 20, paddingTop: 4, gap: 28 },
  about: { gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
