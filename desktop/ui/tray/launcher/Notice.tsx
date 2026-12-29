/** The first time, new to LeafDesk or updating: what became of the tray, and the way back. */
import { StyleSheet, View } from 'react-native';

import { Surface } from '@/ui/Surface';

import { chooseTray } from '../../features/tray/TrayChoice';
import { host } from '../../link/host';
import { usePrefs } from '../../link/prefs';
import { Button } from '../../parts/Button';
import { askingBox, Over } from '../../parts/Moving';
import { Faint, Title } from '../../parts/Words';

export function Notice() {
  const told = usePrefs((prefs) => prefs.trayTold);
  if (told) return null;
  return (
    <Over style={styles.over} scrim={<View style={[StyleSheet.absoluteFill, styles.scrim]} />}>
      <Surface material="sheet" radius={26} style={styles.box} aria-modal {...askingBox}>
        <Title>Your tray now runs Leaf</Title>
        <Faint>It’s Leaf Runtime: your phone’s launcher, with your cards, apps and look. Your apps are on its Drawer page, so their own tray icon is gone.</Faint>
        <Faint>Swipe two fingers sideways to change page. Carry on past the bottom for your pinned tiles, or past the top for At a Glance.</Faint>
        {host.windows ? <Faint>Three fingers up or down do the same from anywhere. First set three-finger swipes to Nothing in Windows’ Touchpad settings.</Faint> : null}
        <Faint>Prefer a mouse? The classic tray suits it better. You can change this any time in LeafDesk’s settings.</Faint>
        <View style={styles.buttons}>
          <Button label="Use the classic tray" onPress={() => chooseTray(false)} />
          <Button main label="Keep Leaf" onPress={() => usePrefs.setState({ trayTold: true })} />
        </View>
      </Surface>
    </Over>
  );
}

const styles = StyleSheet.create({
  over: { alignItems: 'center', justifyContent: 'center', padding: 20 },
  scrim: { backgroundColor: '#0009' },
  box: { width: '100%', maxWidth: 380, padding: 22, gap: 12 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10, paddingTop: 4 },
});
