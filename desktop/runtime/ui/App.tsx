import { Image } from 'expo-image';
import { House, Minus, Shapes, Square, SquareStack, X } from 'lucide-react-native';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';

import { loadFont } from '../../ui/parts/fonts';
import { IconButton } from '../../ui/parts/IconButton';
import { Pill } from '../../ui/parts/Pill';
import { Tab } from '../../ui/parts/Tab';
import { TitleText } from '../../ui/parts/TitleText';

import { frame } from './host';
import { Newer } from './Newer';
import { PhoneFrame } from './PhoneFrame';
import { PlaygroundPane } from './PlaygroundPane';
import { SourcePane } from './SourcePane';
import { begin, leave, pictureOf, playWith, show, useRuntime } from './store';
import { ToolsPane } from './ToolsPane';

/** One window: what you're trying on the left, Leaf in the middle, and what you can do to it on the right. */
export function App() {
  const colors = useColors();
  const family = useUiStore((state) => state.fontFamily);
  const mode = useRuntime((state) => state.showing.mode);
  const playing = useRuntime((state) => state.play !== null);
  const go = (to: 'card' | 'leaf') => {
    leave();
    show({ mode: to });
  };
  useEffect(() => void loadFont(family), [family]);
  useEffect(() => void begin(), []);
  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--accent', colors.accent);
    style.setProperty('--accent-ink', colors.accentInk);
  }, [colors.accent, colors.accentInk]);
  return (
    <View style={[styles.fill, { backgroundColor: colors.backgroundSolid }]}>
      <Behind />
      <View {...drag} style={[styles.bar, !frame && styles.mac]}>
        <View style={styles.side}>
          <Pill style={styles.named}><TitleText strong>Leaf Runtime</TitleText></Pill>
          <Newer />
        </View>
        <View style={styles.tabs}>
          <Tab label="One card" Icon={SquareStack} on={!playing && mode === 'card'} onPress={() => go('card')} />
          <Tab label="On Leaf" Icon={House} on={!playing && mode === 'leaf'} onPress={() => go('leaf')} />
          <Tab label="Playground" Icon={Shapes} on={playing} onPress={() => playing || void playWith('text')} />
        </View>
        <View style={[styles.side, styles.end]}>
          {frame ? (
            <Pill style={styles.buttons}>
              <IconButton bare Icon={Minus} label="Minimise" onPress={frame.minimise} />
              <IconButton bare size={14} Icon={Square} label="Maximise" onPress={frame.maximise} />
              <IconButton bare Icon={X} label="Close" onPress={frame.close} />
            </Pill>
          ) : null}
        </View>
      </View>
      <View style={styles.body}>
        {playing ? <PlaygroundPane /> : <SourcePane />}
        <PhoneFrame />
        <ToolsPane />
      </View>
      <Held />
    </View>
  );
}

function Held() {
  const held = useRuntime((state) => state.held);
  const colors = useColors();
  if (!held) return null;
  return (
    <View style={styles.held}>
      <View style={[styles.drop, { borderColor: colors.accent }]}>
        <TitleText strong>Drop a card pack or XML file</TitleText>
      </View>
    </View>
  );
}

/** The chosen background behind the whole window too, blurred and dimmed so the panels read. */
function Behind() {
  const picture = useRuntime(pictureOf);
  if (!picture) return null;
  return (
    <View style={styles.behind}>
      <View style={styles.larger}>
        <Image source={{ uri: picture }} blurRadius={24} contentFit="cover" transition={200} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, styles.dim]} />
      </View>
    </View>
  );
}

/** Dragging it moves the window (Tauri looks for this by name). */
const drag = { dataSet: { tauriDragRegion: 'deep' } } as object;

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  behind: { ...StyleSheet.absoluteFill, overflow: 'hidden', pointerEvents: 'none' },
  // A blur fades out at its edges, so they're kept out of sight.
  larger: { ...StyleSheet.absoluteFill, transform: [{ scale: 1.15 }] },
  held: { ...StyleSheet.absoluteFill, padding: 16, backgroundColor: 'rgba(10, 10, 10, 0.75)', pointerEvents: 'none' },
  drop: { flex: 1, borderRadius: 24, borderWidth: 2, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  dim: { backgroundColor: 'rgba(10, 10, 10, 0.6)' },
  bar: { height: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, cursor: 'auto', userSelect: 'none' } as object,
  mac: { paddingLeft: 92 },
  side: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  end: { justifyContent: 'flex-end' },
  named: { paddingHorizontal: 14 },
  tabs: { flexDirection: 'row', gap: 6 },
  buttons: { gap: 2 },
  body: { flex: 1, minHeight: 0, flexDirection: 'row', gap: 12, padding: 12, paddingTop: 4 },
});
