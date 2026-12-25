import { X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { StyleSheet, Text, type TextInput, useWindowDimensions, View } from 'react-native';

import type { DeskNotification } from '@/desk/format';
import { useColors } from '@/hooks/useColors';
import { useNoMessages } from '@/hooks/useNoMessages';
import { oneOfEach } from '@/utils/oneOfEach';

import { Button } from '../../parts/Button';
import { Field } from '../../parts/Field';
import { IconButton } from '../../parts/IconButton';
import { Link } from '../../parts/Link';
import { Panel } from '../../parts/Panel';
import { useInset } from '../../parts/Plate';
import { NARROW } from '../../parts/widths';
import { Body, Faint, Title } from '../../parts/Words';

import { answer, useNotifications } from '.';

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
  const colors = useColors();
  const inset = useInset();
  const [reply, setReply] = useState('');
  const field = useRef<TextInput>(null);

  const send = () => {
    const text = reply.trim();
    if (!text) return;
    answer({ t: 'answer', key: n.key, do: 'reply', text });
    setReply('');
    // The Send button took the focus, and is about to go.
    field.current?.focus();
  };

  return (
    <View style={[styles.item, { borderColor: inset }]}>
      <View style={styles.top}>
        <View style={styles.fill}>
          <Faint>{`${n.app} · ${new Date(n.time).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`}</Faint>
        </View>
        <IconButton Icon={X} size={16} label={`Dismiss ${n.title || n.app}`} onPress={() => answer({ t: 'answer', key: n.key, do: 'dismiss' })} />
      </View>
      {n.title ? <Title>{n.title}</Title> : null}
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
    </View>
  );
}

const styles = StyleSheet.create({
  item: { gap: 7, borderTopWidth: 1, paddingTop: 12 },
  top: { flexDirection: 'row', alignItems: 'center' },
  fill: { flex: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
