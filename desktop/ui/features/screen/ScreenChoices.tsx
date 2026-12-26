import { StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';

import { usePrefs, type Prefs } from '../../link/prefs';
import { Choices } from '../../parts/Choices';

/** `size`: the picture's longer side, 0 for the phone's own. `rate`: millions of bits a second. */
export const QUALITY: Record<Prefs['screen']['quality'], { size: number; rate: number }> = {
  sharp: { size: 0, rate: 16 },
  balanced: { size: 1600, rate: 8 },
  light: { size: 1024, rate: 3 },
};

/** In LeafDesk's settings. */
export function ScreenChoices() {
  const { screen, opensIn } = usePrefs();
  const set = (more: Partial<Prefs['screen']>) => usePrefs.setState({ screen: { ...screen, ...more } });
  return (
    <View style={styles.all}>
      <Choices
        title="The phone’s screen and apps"
        about="For the next time you open one."
        choices={[
          { id: 'sharp', label: 'Sharp', about: 'As your phone shows it. Best by cable, or on fast WiFi' },
          { id: 'balanced', label: 'Balanced', about: 'Clear enough to read, and quick to respond' },
          { id: 'light', label: 'Light', about: 'For slow WiFi' },
        ]}
        chosen={screen.quality}
        onChoose={(quality) => set({ quality })}
      />
      <Choices
        title="Open apps in"
        about="When you press one of your phone’s apps. A right click has the others."
        choices={[
          { id: 'window', label: 'A window of its own', about: 'It fits itself to the window as you resize it. Android 10 or later' },
          { id: 'screen', label: 'Phone view', about: 'As if you’d opened it on your phone' },
          { id: 'desktop', label: 'Desktop view', about: 'Beside what’s on your phone. Not every phone can' },
        ]}
        chosen={opensIn}
        onChoose={(where) => usePrefs.setState({ opensIn: where })}
      />
      <Row variant="toggle" label="Play its sound here" description="Instead of on your phone. Android 11 or later" value={screen.sound} onValueChange={(sound) => set({ sound })} />
      <Row variant="toggle" label="Turn off its own screen" description="Your phone stays dark in Phone and Desktop view. Apps in their own window leave it on" value={screen.dark} onValueChange={(dark) => set({ dark })} />
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: 10 } });
