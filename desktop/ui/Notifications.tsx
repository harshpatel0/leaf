import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { DeskNotification } from '@/desk/format';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

import { Button } from './Button';
import { answer, usePhone } from './phone';

/** Shown before "Show all". */
const FEW = 3;

/** What's in the phone's notification shade, to read, dismiss and reply to. */
export function Notifications() {
  const colors = useColors();
  const fonts = useFontFamily();
  const notifications = usePhone((state) => state.notifications);
  const [all, setAll] = useState(false);
  if (notifications.length === 0) return null;
  return (
    <Surface material="card" radius={26} style={styles.card}>
      <Text style={[styles.title, { fontFamily: fonts.heavy, color: colors.text }]}>Notifications</Text>
      {(all ? notifications : notifications.slice(0, FEW)).map((n) => <Item key={n.key} notification={n} />)}
      {notifications.length > FEW ? <Button label={all ? 'Show fewer' : `Show all ${notifications.length}`} onPress={() => setAll(!all)} /> : null}
    </Surface>
  );
}

function Item({ notification: n }: { notification: DeskNotification }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [reply, setReply] = useState('');
  const faint = [styles.body, { fontFamily: fonts.regular, color: colors.textMuted }];
  const text = [styles.body, { fontFamily: fonts.regular, color: colors.text }];

  const send = () => {
    const words = reply.trim();
    if (!words) return;
    answer({ t: 'answer', key: n.key, do: 'reply', text: words });
    setReply('');
  };

  return (
    <View style={styles.item}>
      <Text style={faint}>{`${n.app} · ${new Date(n.time).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`}</Text>
      {n.title ? <Text style={[styles.name, { fontFamily: fonts.semibold, color: colors.text }]}>{n.title}</Text> : null}
      {n.messages?.length
        ? n.messages.map((m, i) => (
            <Text key={`${m.time}-${i}`} selectable style={text}>
              <Text style={{ color: colors.textMuted }}>{`${m.sender ?? 'You'}: `}</Text>
              {m.text}
            </Text>
          ))
        : n.text ? <Text selectable style={text}>{n.text}</Text> : null}
      {n.canReply ? (
        <TextInput
          value={reply} onChangeText={setReply} onSubmitEditing={send} placeholder="Reply" placeholderTextColor={colors.textMuted}
          accessibilityLabel={`Reply to ${n.title || n.app}`} style={[styles.input, { fontFamily: fonts.regular, color: colors.text, borderColor: colors.textMuted }]}
        />
      ) : null}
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
  title: { fontSize: 22 },
  item: { gap: 6 },
  name: { fontSize: 16 },
  body: { fontSize: 14, lineHeight: 20 },
  input: { height: 44, borderRadius: 22, borderWidth: 1, paddingHorizontal: 16, fontSize: 15, marginTop: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
