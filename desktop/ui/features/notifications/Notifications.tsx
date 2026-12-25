import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { DeskNotification } from '@/desk/format';
import { useColors } from '@/hooks/useColors';
import { Surface } from '@/ui/Surface';

import { Button } from '../../parts/Button';
import { Field } from '../../parts/Field';
import { Body, Faint, Title } from '../../parts/Words';

import { answer, useNotifications } from '.';

/** Shown before "Show all". */
const FEW = 3;

/** What's in the phone's notification shade, to read, dismiss and reply to. */
export function Notifications() {
  const { list } = useNotifications();
  const [all, setAll] = useState(false);
  if (list.length === 0) return null;
  return (
    <Surface material="card" radius={26} style={styles.card}>
      <Title>Notifications</Title>
      {(all ? list : list.slice(0, FEW)).map((n) => <Item key={n.key} notification={n} />)}
      {list.length > FEW ? <Button label={all ? 'Show fewer' : `Show all ${list.length}`} onPress={() => setAll(!all)} /> : null}
    </Surface>
  );
}

function Item({ notification: n }: { notification: DeskNotification }) {
  const colors = useColors();
  const [reply, setReply] = useState('');

  const send = () => {
    const text = reply.trim();
    if (!text) return;
    answer({ t: 'answer', key: n.key, do: 'reply', text });
    setReply('');
  };

  return (
    <View style={styles.item}>
      <Faint>{`${n.app} · ${new Date(n.time).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`}</Faint>
      {n.title ? <Title>{n.title}</Title> : null}
      {n.messages?.length
        ? n.messages.map((m, i) => (
            <Body key={`${m.time}-${i}`}>
              <Text style={{ color: colors.textMuted }}>{`${m.sender ?? 'You'}: `}</Text>
              {m.text}
            </Body>
          ))
        : n.text ? <Body>{n.text}</Body> : null}
      {n.canReply ? <Field value={reply} onChange={setReply} onEnter={send} placeholder="Reply" label={`Reply to ${n.title || n.app}`} /> : null}
      <View style={styles.row}>
        {reply.trim() ? <Button label="Send" main onPress={send} /> : null}
        {n.actions.map((a) => <Button key={a.index} label={a.title} onPress={() => answer({ t: 'answer', key: n.key, do: 'action', index: a.index })} />)}
        <Button label="Dismiss" onPress={() => answer({ t: 'answer', key: n.key, do: 'dismiss' })} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 18 },
  item: { gap: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
