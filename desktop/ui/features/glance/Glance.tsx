import * as Clipboard from 'expo-clipboard';
import { ChevronDown, ChevronUp, Copy, Sparkles, X } from 'lucide-react-native';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { useRootStore, type RootCard } from '@/data/rootStore';
import type { DeskGlance, DeskNotification } from '@/desk/format';
import { GLANCE_SOURCES } from '@/glance/sources';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { WIDGETS } from '@/root/registry';

import { tell, useLink } from '../../link/link';
import { Button } from '../../parts/Button';
import { Guarded } from '../../parts/Guarded';
import { IconButton } from '../../parts/IconButton';
import { Panel } from '../../parts/Panel';
import { mouse } from '../../parts/mouse';
import { useInset } from '../../parts/Plate';
import { Still, useStill } from '../../parts/Still';
import { Faint, Title } from '../../parts/Words';
import { openCard } from '../cards/Pins';
import { useNotifications } from '../notifications';
import { notificationMenu } from '../notifications/menu';
import { Inside } from '../notifications/Notifications';
import { useReady } from '../ready';
import { take } from '../transfers/take';

import { dismiss, useGlance } from '.';

export function Glance() {
  const { list } = useGlance();
  /** One at a time, as on the phone. */
  const [open, setOpen] = useState<string | null>(null);
  if (list.length === 0) return null;
  return (
    <Panel title="At a Glance">
      {list.map((item) => <Item key={item.id} item={item} open={item.id === open} onToggle={() => setOpen(item.id === open ? null : item.id)} />)}
    </Panel>
  );
}

const copyCode = (code: string) =>
  void Clipboard.setStringAsync(code.replace(/[- ]/g, '')).then(() => tell('Code copied'), () => tell('This computer’s clipboard didn’t take it.'));

const copyPhoto = (photo: string) => void take([{ photo }], 'copy');

/** What a press opens out: the picture, the card it's about, or the live notification it is. */
type Within = { photo: string } | { card: RootCard } | { notification: DeskNotification };

const LIVE = 'live:';

function useWithin({ id, card: about, photo }: DeskGlance): Within | null {
  const { ready } = useReady();
  const card = useRootStore((state) => state.cards.find((one) => one.id === about));
  const notification = useNotifications((state) => (id.startsWith(LIVE) ? state.list.find((one) => one.key === id.slice(LIVE.length)) : undefined));
  // Asking for the picture has the phone ask you, unless you've allowed that.
  if (photo) return ready ? { photo } : null;
  if (card && !card.deactivated && Object.hasOwn(WIDGETS, card.type)) return { card };
  return notification ? { notification } : null;
}

function Item({ item, open, onToggle }: { item: DeskGlance; open: boolean; onToggle: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const inset = useInset();
  const mayEdit = useLink((link) => link.may.includes('edit'));
  const within = useWithin(item);
  const Icon = GLANCE_SOURCES.find((source) => source.id === item.source)?.Icon ?? Sparkles;
  const { code, photo } = item;
  const copy = code ? () => copyCode(code) : photo ? () => copyPhoto(photo) : null;
  // A code has nothing more to it, so a press copies it.
  const press = within ? onToggle : copy;
  const Chevron = open ? ChevronUp : ChevronDown;
  const words = (
    <>
      <View style={[styles.icon, { backgroundColor: inset }]}>
        {photo && within ? <Still what={{ photo }} style={styles.still} missing={<Icon size={17} color={colors.accent} />} /> : <Icon size={17} color={colors.accent} />}
      </View>
      <View style={styles.fill}>
        {code ? <Text style={[styles.code, { color: colors.text, fontFamily: fonts.bold }]}>{code}</Text> : <Title>{item.title}</Title>}
        {item.text ? <Faint>{item.text}</Faint> : null}
      </View>
      {within ? <Chevron size={16} color={colors.textMuted} /> : null}
    </>
  );
  const about = within && 'notification' in within ? within.notification : null;
  return (
    <View {...mouse({ onContextMenu: about ? (event) => notificationMenu(event, about) : undefined })} style={styles.all}>
      <View style={styles.item}>
        {press ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={within ? { expanded: open } : undefined}
            accessibilityLabel={within ? item.title : `${item.title}. Copy`}
            onPress={press}
            style={styles.words}
          >
            {words}
          </Pressable>
        ) : (
          <View style={styles.words}>{words}</View>
        )}
        {copy ? <IconButton Icon={Copy} size={16} label={code ? 'Copy the code' : 'Copy the picture'} onPress={copy} /> : null}
        {mayEdit ? <IconButton Icon={X} size={16} label={`Dismiss ${item.title}`} onPress={() => dismiss(item.id)} /> : null}
      </View>
      {open && within ? (
        <Guarded retry={within}>
          <Opened within={within} />
        </Guarded>
      ) : null}
    </View>
  );
}

function Opened({ within }: { within: Within }) {
  const inset = useInset();
  if ('photo' in within) return <Picture photo={within.photo} />;
  return (
    <View style={[styles.opened, { borderColor: inset }]}>
      {'card' in within ? <CardInside card={within.card} /> : <Inside notification={within.notification} />}
    </View>
  );
}

const nothing = () => {};

/** The card itself, as it is on Root before it's opened. */
function CardInside({ card }: { card: RootCard }) {
  const { Body } = WIDGETS[card.type];
  const whole = () => openCard(card.id);
  return (
    <>
      <Body
        card={card}
        expanded
        fullscreen={false}
        narrow={false}
        header={null}
        update={(patch) => useRootStore.getState().updateCardData(card.id, patch)}
        toggleExpanded={nothing}
        openFullscreen={whole}
      />
      <View style={styles.row}>
        <Button label="Open by itself" onPress={whole} />
      </View>
    </>
  );
}

const SIZE = 1024;

function Picture({ photo }: { photo: string }) {
  const uri = useStill({ photo }, SIZE);
  const inset = useInset();
  return (
    <>
      <View style={[styles.picture, { backgroundColor: inset }]}>
        {uri ? <Image source={{ uri }} style={styles.whole} resizeMode="contain" accessible={false} /> : <Faint>{uri === null ? 'Your phone couldn’t show it.' : 'Loading…'}</Faint>}
      </View>
      <View style={styles.row}>
        <Button label="Copy" main onPress={() => copyPhoto(photo)} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  all: { gap: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  words: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  still: { width: 36, height: 36, borderRadius: 18 },
  fill: { flex: 1, minWidth: 0 },
  code: { fontSize: 20, letterSpacing: 3 },
  opened: { gap: 10, borderTopWidth: 1, paddingTop: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  picture: { height: 260, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  whole: { width: '100%', height: '100%' },
});
