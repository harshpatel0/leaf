import { Minus, X } from 'lucide-react-native';
import { useEffect } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { DemoBackdrop } from '@/showcase/look';

import { loadFont } from '../../ui/parts/fonts';
import { IconButton } from '../../ui/parts/IconButton';
import { Slide } from '../../ui/parts/Moving';
import { Plate } from '../../ui/parts/Plate';
import { TitleText } from '../../ui/parts/TitleText';

import { frame } from './host';
import { Newer } from './Newer';
import { Done, Failed, Guide, Installing, Ready, Waiting, Which } from './steps';
import { useInstaller, watch } from './store';

/** One window that puts Leaf on a phone. It looks as LeafDesk does before you've paired. */
export function App() {
  const colors = useColors();
  const fonts = useFontFamily();
  const family = useUiStore((state) => state.fontFamily);
  useEffect(() => void loadFont(family), [family]);
  useEffect(watch, []);
  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--accent', colors.accent);
    style.setProperty('--accent-ink', colors.accentInk);
  }, [colors.accent, colors.accentInk]);
  const { id, body } = useStep();
  return (
    <View style={[styles.fill, { backgroundColor: colors.backgroundSolid }]}>
      <View style={styles.behind}><View style={styles.larger}><DemoBackdrop /></View></View>
      <View {...drag} style={[styles.bar, !frame && styles.mac]}>
        <TitleText strong>Leaf Installer</TitleText>
        {frame ? (
          <View style={styles.buttons}>
            <IconButton bare Icon={Minus} label="Minimise" onPress={frame.minimise} />
            <IconButton bare Icon={X} label="Close" onPress={frame.close} />
          </View>
        ) : null}
      </View>
      <View style={styles.head}>
        <Image source={require('../../../assets/icon.png')} style={styles.icon} accessible={false} />
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }]}>Put Leaf on your phone</Text>
      </View>
      <Slide id={id} at={null}>
        <ScrollView contentContainerStyle={styles.under}>
          <Plate radius={30} style={styles.box}>{body}</Plate>
          <Newer />
        </ScrollView>
      </Slide>
    </View>
  );
}

/** What there is to do now. */
function useStep(): { id: string; body: React.ReactNode } {
  const { doing, phones, chosen } = useInstaller();
  if (doing.now === 'installing') return { id: 'installing', body: <Installing name={doing.phone.name} progress={doing.progress} /> };
  if (doing.now === 'done') return { id: 'done', body: <Done phone={doing.phone} /> };
  if (doing.now === 'failed') return { id: 'failed', body: <Failed why={doing.why} phone={doing.phone} /> };
  const phone = phones.find((p) => p.hardware === chosen) ?? (phones.length === 1 ? phones[0] : undefined);
  if (phone?.state === 'ready') return { id: `ready ${phone.hardware}`, body: <Ready phone={phone} /> };
  if (phone) return { id: `${phone.state} ${phone.hardware}`, body: <Waiting phone={phone} /> };
  if (phones.length > 1) return { id: 'which', body: <Which phones={phones} /> };
  return { id: 'guide', body: <Guide /> };
}

/** Dragging it moves the window (Tauri looks for this by name). */
const drag = { dataSet: { tauriDragRegion: 'deep' } } as object;

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  behind: { ...StyleSheet.absoluteFill, overflow: 'hidden', pointerEvents: 'none' },
  // A blur fades out at its edges, so they're kept out of sight.
  larger: { ...StyleSheet.absoluteFill, transform: [{ scale: 1.15 }] },
  bar: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 12, cursor: 'auto', userSelect: 'none' } as object,
  mac: { paddingLeft: 84 },
  buttons: { flexDirection: 'row', gap: 2 },
  /** It stays put as what's under it changes. */
  head: { alignItems: 'center', gap: 14, paddingHorizontal: 24, paddingTop: 12, paddingBottom: 22 },
  icon: { width: 76, height: 76, borderRadius: 20 },
  title: { fontSize: 28, letterSpacing: -0.5, textAlign: 'center' },
  under: { alignItems: 'center', paddingHorizontal: 24, paddingBottom: 28 },
  box: { width: '100%', maxWidth: 500, padding: 26 },
});
