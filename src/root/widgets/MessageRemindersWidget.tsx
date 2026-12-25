import { MessageCircle, X } from 'lucide-react-native';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { removeQueued, type QueuedMessage } from '@/data/messagesStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { launchApp } from '@/native/apps';
import { openNotification } from '@/native/notifications';
import type { WidgetBodyProps, WidgetDefinition } from '@/root/types';
import { haptics } from '@/utils/haptics';

const itemsOf = (card: { data: Record<string, unknown> }) => (card.data.items as QueuedMessage[] | undefined) ?? [];

/** Tap a reminder: the chat it came from, or failing that, the app. */
async function go(item: QueuedMessage) {
  haptics.step();
  if (!(await openNotification(item.key))) launchApp(item.packageName);
}

function RemindersBody({ card, header }: WidgetBodyProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const items = itemsOf(card);
  return (
    <View style={styles.gap}>
      {header}
      {items.map((item) => (
        <View key={item.key} style={styles.row}>
          <Pressable style={styles.main} onPress={() => void go(item)}>
            {item.iconUri ? (
              <Image source={{ uri: item.iconUri }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.initial, { backgroundColor: colors.accent }]}>
                <Text style={[styles.initialText, { color: colors.backgroundSolid, fontFamily: fonts.heavy }]}>
                  {item.title.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={styles.text}>
              <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={[styles.msg, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={2}>
                {item.text}
              </Text>
            </View>
          </Pressable>
          <Pressable
            hitSlop={10}
            onPress={() => {
              haptics.step();
              removeQueued(card.id, item.key);
            }}
          >
            <X size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

export const messageRemindersWidget: WidgetDefinition = {
  type: 'messagereminders',
  name: 'Message reminders',
  Icon: MessageCircle,
  title: () => 'Reply later',
  Body: RemindersBody,
  summary: (card) => `${itemsOf(card).length} to reply to`,
  hiddenFromPicker: true,
};

const styles = StyleSheet.create({
  gap: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  initial: { alignItems: 'center', justifyContent: 'center' },
  initialText: { fontSize: 18 },
  text: { flex: 1 },
  name: { fontSize: 15 },
  msg: { fontSize: 14 },
});
