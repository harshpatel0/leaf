import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { DemoBackdrop } from '@/showcase/look';
import { Showcase } from '@/showcase/Showcase';

/** What Leaf can do, again: Settings → About Leaf → Take the tour. Changes no settings. */
export default function Tour() {
  return (
    <View style={styles.fill}>
      <DemoBackdrop />
      <Showcase doneLabel="Done" onDone={() => router.back()} onBack={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
