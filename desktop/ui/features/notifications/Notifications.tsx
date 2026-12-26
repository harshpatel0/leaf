import { X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, type TextInput, useWindowDimensions, View } from 'react-native';

import type { DeskNotification } from '@/desk/format';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNoMessages } from '@/hooks/useNoMessages';
import { oneOfEach } from '@/utils/oneOfEach';

import { fast, useLink } from '../../link/link';
import { iconAt, pictureAt } from '../../link/pictures';
import { Button } from '../../parts/Button';
import { Field } from '../../parts/Field';
import { IconButton } from '../../parts/IconButton';
import { Link } from '../../parts/Link';
import { Panel } from '../../parts/Panel';
import { mouse } from '../../parts/mouse';
import { useInset } from '../../parts/Plate';
import { NARROW } from '../../parts/widths';
import { Body, Faint, Title } from '../../parts/Words';

import { answer, useNotifications } from '.';
import { notificationMenu } from './menu';
import { GAP } from '@/utils/gap';

const FACE = 40;
const BADGE = 18;

/** Shown before "Show all", on a window too narrow for them to have a side of their own. */
const FEW = 3;

/** What's in the phone's notification shade, to read, dismiss and reply to. */
export function Notifications() {
  const { list } = useNotifications();
  const { width } = useWindowDimensions();
  const [all, setAll] = useState(false);
  const few = width < NARROW;
  if (few && list.length === 0) return null;
  return (
    <Panel title="Notifications" action={few && list.length > FEW ? <Link label={all ? 'Show fewer' : `Show all ${list.length}`} onPress={() => setAll(!all)} /> : null}>
      {list.length === 0 ? <Nothing /> : null}
      {(few && !all ? list.slice(0, FEW) : list).map((n) => <Item key={n.key} notification={n} />)}
    </Panel>
  );
}

/** Another line each time it's emptied. */
function Nothing() {
  return <Faint>{useNoMessages()}</Faint>;
}

function Item({ notification: n }: { notification: DeskNotification }) {
  const inset = useInset();
  return (
    <View {...mouse({ onContextMenu: (event) => notificationMenu(event, n) })} style={[styles.item, { borderColor: inset }]}>
      <View style={styles.top}>
        <Face notification={n} />
        <View style={styles.fill}>
          {n.title ? <Title>{n.title}</Title> : null}
          <Faint>{`${n.app}${GAP}${new Date(n.time).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`}</Faint>
        </View>
        <IconButton Icon={X} size={16} label={`Dismiss ${n.title || n.app}`} onPress={() => answer({ t: 'answer', key: n.key, do: 'dismiss' })} />
      </View>
      <Inside notification={n} />
    </View>
  );
}

/** What it says, and what you can do about it. */
export function Inside({ notification: n }: { notification: DeskNotification }) {
  const colors = useColors();
  const [reply, setReply] = useState('');
  const field = useRef<TextInput>(null);

  // Reply was pressed on one of the computer's own notifications, which can't take one here.
  const writing = useNotifications((state) => state.writing === n.key);
  useEffect(() => {
    if (!writing) return;
    field.current?.focus();
    useNotifications.setState({ writing: null });
  }, [writing]);

  const send = () => {
    const text = reply.trim();
    if (!text) return;
    answer({ t: 'answer', key: n.key, do: 'reply', text });
    setReply('');
    // The Send button took the focus, and is about to go.
    field.current?.focus();
  };

  return (
    <>
      {n.messages?.length
        ? n.messages.map((m, i) => (
            <Body key={`${m.time}-${i}`}>
              <Text style={{ color: colors.textMuted }}>{`${m.sender ?? 'You'}: `}</Text>
              {m.text}
            </Body>
          ))
        : n.text ? <Body>{n.text}</Body> : null}
      {n.canReply ? <Field ref={field} value={reply} onChange={setReply} onEnter={send} placeholder="Reply" label={`Reply to ${n.title || n.app}`} /> : null}
      <View style={styles.row}>
        {reply.trim() ? <Button label="Send" main onPress={send} /> : null}
        {oneOfEach(n.actions).map((a) => <Button key={a.index} label={a.title} onPress={() => answer({ t: 'answer', key: n.key, do: 'action', index: a.index })} />)}
      </View>
    </>
  );
}

/** Who wrote, with the app's icon in the corner. Without a picture, the app's icon, or a letter. */
function Face({ notification: { app, title, messages, icon, picture } }: { notification: DeskNotification }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const inset = useInset();
  const [missing, setMissing] = useState<string[]>([]);
  // An address that failed may have been for what this computer keeps, and isn't the one once there's something faster.
  useLink(fast);
  const has = (uri?: string) => (uri && !missing.includes(uri) ? uri : undefined);
  const lost = (uri: string) => () => setMissing((all) => [...all, uri]);
  const face = has(pictureAt(picture));
  const mark = has(iconAt(icon));
  if (!face && !messages && mark) return <Image source={{ uri: mark }} onError={lost(mark)} style={styles.face} resizeMode="contain" accessible={false} />;
  return (
    <View style={styles.face}>
      {face ? (
        <Image source={{ uri: face }} onError={lost(face)} style={[styles.face, messages ? styles.round : styles.square]} resizeMode="cover" accessible={false} />
      ) : (
        <View style={[styles.face, styles.round, styles.letter, { backgroundColor: inset }]}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 17, color: colors.text }}>{[...(title || app)][0]?.toUpperCase()}</Text>
        </View>
      )}
      {mark ? <Image source={{ uri: mark }} onError={lost(mark)} style={styles.badge} resizeMode="contain" accessible={false} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  face: { width: FACE, height: FACE },
  round: { borderRadius: FACE / 2 },
  square: { borderRadius: 10 },
  letter: { alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: -4, bottom: -4, width: BADGE, height: BADGE },
  item: { gap: 7, borderTopWidth: 1, paddingTop: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fill: { flex: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
