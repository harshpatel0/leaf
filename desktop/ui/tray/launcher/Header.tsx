/** Where a phone has its status bar: your phone's name and how it is, and the handle that pulls down At a Glance. */
import { AppWindow, Bell, ChevronsDown, Power } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useMessagesStore } from '@/data/messagesStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

import { useAssistant } from '../../features/assistant';
import { useNotifications } from '../../features/notifications';
import { status } from '../../features/status';
import { host } from '../../link/host';
import { usePrefs } from '../../link/prefs';
import { IconButton } from '../../parts/IconButton';
import { elementOf, mouse } from '../../parts/mouse';
import { TitleText } from '../../parts/TitleText';

import { pullsFrom } from './swipes';

export const HEADER = 44;
/** Pulled this far, letting go opens At a Glance, and this far, Leaf Assistant. */
const GLANCE_AT = 36;
const ASSISTANT_AT = 150;

const glance = () => useMessagesStore.getState().setOpen(true);

interface Props {
  name: string;
  here: boolean;
  onNotifications: () => void;
}

export function Header({ name, here, onNotifications }: Props) {
  const colors = useColors();
  const count = useNotifications((state) => state.list.length);
  const pulls = usePrefs((prefs) => prefs.trayPull);
  const [over, setOver] = useState(false);
  const { Status } = status;
  return (
    <View style={styles.header} {...pullsFrom('down')} {...mouse({ onPointerEnter: () => setOver(true), onPointerLeave: () => setOver(false) })}>
      <View style={[styles.dot, { backgroundColor: here ? colors.accent : colors.danger }]} />
      <View style={styles.name}>
        <TitleText strong>{name}</TitleText>
      </View>
      {/* Your phone's name gives way before these do. */}
      {here && Status ? (
        <View style={styles.status}>
          <Status />
        </View>
      ) : null}
      <View style={styles.fill} />
      {pulls !== 'off' ? <Handle shown={over} assistant={pulls === 'assistant'} /> : null}
      {count > 0 ? <IconButton bare hinted Icon={Bell} label={`Notifications (${count})`} onPress={onNotifications} /> : null}
      <IconButton bare hinted Icon={AppWindow} label="Open LeafDesk" onPress={() => void host.call('open_main')} />
      <IconButton bare hinted Icon={Power} label="Exit LeafDesk" onPress={() => void host.call('quit')} />
    </View>
  );
}

/** Press for At a Glance, or drag it down. Shown while the mouse is on the header, and always where there's no hovering. */
function Handle({ shown, assistant }: { shown: boolean; assistant: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const ref = useRef<View>(null);
  const [pulled, setPulled] = useState<number | null>(null);
  const [touch] = useState(() => window.matchMedia('(hover: none)').matches);
  useEffect(() => {
    const handle = elementOf(ref);
    if (!handle) return;
    let from: number | null = null;
    let far = 0;
    const down = (event: PointerEvent) => {
      [from, far] = [event.clientY, 0];
      handle.setPointerCapture(event.pointerId);
      setPulled(0);
    };
    const move = (event: PointerEvent) => {
      if (from === null) return;
      far = Math.max(0, event.clientY - from);
      setPulled(far);
    };
    const up = () => {
      if (from === null) return;
      from = null;
      setPulled(null);
      if (assistant && far >= ASSISTANT_AT) useAssistant.setState({ open: true });
      // A press without a drag too.
      else if (far >= GLANCE_AT || far < 4) glance();
    };
    const cancel = () => {
      from = null;
      setPulled(null);
    };
    const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: cancel } as const;
    for (const [name, heard] of Object.entries(events)) handle.addEventListener(name, heard as EventListener);
    return () => {
      for (const [name, heard] of Object.entries(events)) handle.removeEventListener(name, heard as EventListener);
    };
  }, [assistant]);
  const will = pulled === null ? null : assistant && pulled >= ASSISTANT_AT ? 'Leaf Assistant' : pulled >= GLANCE_AT ? 'At a Glance' : 'Pull down';
  return (
    <View ref={ref} accessibilityRole="button" accessibilityLabel="At a Glance" style={[styles.handle, { opacity: shown || touch || pulled !== null ? 1 : 0 }]}>
      <ChevronsDown size={18} color={colors.accentText} />
      {will ? (
        <Surface material="sheet" radius={16} style={[styles.pulled, { top: 34 + Math.min(pulled ?? 0, ASSISTANT_AT + 30) }]}>
          <Text numberOfLines={1} style={{ color: colors.text, fontFamily: fonts.semibold, fontSize: 13 }}>{will}</Text>
        </Surface>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { position: 'absolute', top: 0, left: 0, right: 0, height: HEADER, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 16, paddingRight: 6, zIndex: 5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  name: { flexShrink: 1, minWidth: 0 },
  status: { flexShrink: 0 },
  fill: { flex: 1 },
  handle: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', cursor: 'grab', touchAction: 'none', userSelect: 'none' } as object,
  pulled: { position: 'absolute', right: -40, width: 130, alignItems: 'center', paddingVertical: 8 },
});
