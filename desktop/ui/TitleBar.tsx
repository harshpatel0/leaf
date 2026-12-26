import { Bluetooth, Cable, ChevronDown, LayoutDashboard, Link2Off, Minus, Plus, Settings as Gear, Smartphone, Square, Spline, X } from 'lucide-react-native';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useColors } from '@/hooks/useColors';

import { FEATURES } from './features';
import { directChoice } from './features/direct/choice';
import { SpeedNow } from './features/direct/SpeedNow';
import { host, type Phone } from './link/host';
import { connected, show, useLink, way } from './link/link';
import { openPage, usePages } from './pages';
import { askYou } from './parts/Asking';
import { IconButton } from './parts/IconButton';
import { openMenu } from './parts/Menu';
import { pressed, type Mouse } from './parts/mouse';
import { useOnPage } from './parts/onPage';
import { Pill } from './parts/Pill';
import { Tab } from './parts/Tab';
import { TitleText } from './parts/TitleText';
import { NAMED, NARROW, TIGHT, WIDE } from './parts/widths';
import { openSettings } from './Settings';

export const TITLE_HEIGHT = 52;

/** Dragging it moves the window (Tauri looks for this by name), apart from the buttons on it. */
const drag = { dataSet: { tauriDragRegion: 'deep' } } as object;

/** LeafDesk draws its own frame. On a Mac the system's buttons stay, over the left end. */
export function TitleBar({ running, pairing, onPair }: { /** Started, and not locked. */ running: boolean; pairing: boolean; onPair: () => void }) {
  const link = useLink();
  const { open } = usePages();
  const { width } = useWindowDimensions();
  const phone = link.phones.find((p) => p.id === link.phone);
  const here = running && connected(link);
  const pages = here && !pairing ? FEATURES.flatMap(({ name, page }) => (page && (!page.permission || link.may.includes(page.permission)) ? [{ name, ...page }] : [])) : [];

  const phoneMenu = (event: Mouse) => {
    if (!phone) return;
    openMenu(event, [
      ...link.phones.map((p) => ({ label: p.name, Icon: Smartphone, chosen: p.id === phone.id, onPress: () => void show(p.id) })),
      ...directChoice(),
      { label: 'Pair another phone', Icon: Plus, onPress: onPair },
      { label: 'LeafDesk settings', Icon: Gear, onPress: openSettings },
      {
        label: `Unpair ${phone.name}`,
        Icon: Link2Off,
        danger: true,
        onPress: () =>
          askYou(`Unpair ${phone.name}?`, 'What this computer has kept of it is deleted. To use it again you’ll scan a new code.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Unpair', style: 'destructive', onPress: () => void host.call('unpair', { phone: phone.id }) },
          ]),
      },
    ]);
  };

  return (
    <View {...drag} style={[styles.bar, !host.frame && styles.mac]}>
      <View style={styles.side}>
        <Pill style={(!phone || !running || !here || width >= WIDE) && styles.about}>
          {phone && running ? <PhoneName name={phone.name} by={way(link)} onPress={phoneMenu} /> : <View style={styles.named}><TitleText strong>LeafDesk</TitleText></View>}
          {here && width >= WIDE ? FEATURES.map(({ name, Status }) => (Status ? <Status key={name} /> : null)) : null}
          {phone && running && !here && width >= NARROW ? <TitleText>Not connected</TitleText> : null}
        </Pill>
      </View>
      {pages.length > 0 ? (
        <View style={styles.pages}>
          {width >= NAMED ? (
            <>
              <Tab label="Home" Icon={LayoutDashboard} on={open === null} onPress={() => openPage(null)} />
              {pages.map((p) => <Tab key={p.name} label={p.label} Icon={p.Icon} on={open === p.name} onPress={() => openPage(p.name)} />)}
            </>
          ) : (
            <Pill>
              <IconButton bare Icon={LayoutDashboard} label="Home" on={open === null} onPress={() => openPage(null)} />
              {pages.map((p) => <IconButton key={p.name} bare Icon={p.Icon} label={p.label} on={open === p.name} onPress={() => openPage(p.name)} />)}
            </Pill>
          )}
        </View>
      ) : null}
      <View style={[styles.side, styles.end, width < NARROW && styles.whole]}>
        {here && !pairing ? <SpeedNow /> : null}
        {running || host.frame ? (
          <Pill style={styles.tools}>
            {here && !pairing ? FEATURES.map(({ name, Tool }) => (Tool ? <Tool key={name} /> : null)) : null}
            {running && !(phone && width < TIGHT) ? <IconButton bare Icon={Gear} label="LeafDesk settings" onPress={openSettings} /> : null}
            {host.frame ? (
              <>
                <IconButton bare Icon={Minus} label="Minimise" onPress={host.frame.minimise} />
                <IconButton bare size={14} Icon={Square} label="Maximise" onPress={host.frame.maximise} />
                <IconButton bare Icon={X} label="Close" onPress={host.frame.close} />
              </>
            ) : null}
          </Pill>
        ) : null}
      </View>
    </View>
  );
}

const BY = { cable: 'connected by cable', wifi: 'connected over WiFi', direct: 'connected over WiFi Direct', bluetooth: 'connected over Bluetooth' } as const;

function PhoneName({ name, by, onPress }: { name: string; by: Phone['way']; onPress: (event: Mouse) => void }) {
  const colors = useColors();
  const page = useOnPage();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${by ? BY[by] : 'not connected'}`} onPress={pressed(onPress)} style={styles.phone}>
      <View style={[styles.dot, { backgroundColor: by ? colors.accent : colors.danger }]} />
      <TitleText strong>{name}</TitleText>
      {by === 'bluetooth' ? <Bluetooth size={14} style={styles.icon} color={page.strong} /> : by === 'direct' ? <Spline size={14} style={styles.icon} color={colors.accent} /> : by === 'cable' ? <Cable size={14} style={styles.icon} color={page.strong} /> : null}
      <ChevronDown size={15} style={styles.icon} color={page.strong} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { height: TITLE_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, cursor: 'auto', userSelect: 'none' } as object,
  mac: { paddingLeft: 84 },
  side: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  end: { justifyContent: 'flex-end' },
  about: { paddingRight: 12, gap: 4 },
  tools: { flexShrink: 0, gap: 2 },
  /** The phone's name gives way first. */
  whole: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  pages: { flexDirection: 'row', gap: 6 },
  phone: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 34, paddingHorizontal: 10, borderRadius: 17, flexShrink: 1, minWidth: 0 },
  named: { paddingLeft: 12 },
  icon: { flexShrink: 0 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
