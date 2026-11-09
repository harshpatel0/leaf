import { Clock, Send, Trash2 } from 'lucide-react-native';
import { memo, useEffect, useState } from 'react';
import { BackHandler, Image, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { attachmentLabel, clearChat, queueMessage, useMessagesStore } from '@/data/messagesStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { invokeNotificationAction, openNotification, replyToNotification, type NativeMessageNotification } from '@/native/notifications';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** Same spring as a card expanding (CardFrame's BODY_SPRING). */
const SPRING = { duration: 540, dampingRatio: 0.9 };
const COMMIT_PX = 110;

/**
 * Swipe down on Tiles: the drawers make way and your message notifications slide down as cards, newest at the bottom.
 * Read live from the notification shade - nothing is saved. Swipe a card right to clear it, left to queue it on the
 * "Reply later" card on Root; reply or use the app's own buttons right here.
 */
export function MessagesPane() {
  const open = useMessagesStore((s) => s.open);
  const [mounted, setMounted] = useState(open);
  const { height } = useWindowDimensions();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (open) {
      setMounted(true);
      progress.value = withSpring(1, SPRING);
    } else {
      progress.value = withTiming(0, { duration: 220 }, (done) => {
        if (done) runOnJS(setMounted)(false);
      });
    }
  }, [open, progress]);

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      useMessagesStore.getState().setOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [open]);

  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, progress.value * 1.5),
    transform: [{ translateY: (progress.value - 1) * height * 0.5 }],
  }));
  // Pull the pane back up to close it.
  const close = () => useMessagesStore.getState().setOpen(false);
  const pullUp = Gesture.Pan()
    .activeOffsetY(-24)
    .failOffsetX([-30, 30])
    .onEnd((e) => {
      if (e.translationY < -60 || e.velocityY < -600) runOnJS(close)();
    });

  if (!mounted) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]} pointerEvents={open ? 'auto' : 'none'}>
      <GestureDetector gesture={pullUp}>
        <PaneBody />
      </GestureDetector>
    </Animated.View>
  );
}

function PaneBody() {
  const chats = useMessagesStore((s) => s.chats);
  const access = useMessagesStore((s) => s.access);
  const colors = useColors();
  const fonts = useFontFamily();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.pane, { backgroundColor: colors.overlayScrim, paddingTop: insets.top + 8 }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => useMessagesStore.getState().setOpen(false)} />
      <ScrollView
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 90 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {chats.length === 0 ? (
          <Text style={[styles.empty, { color: colors.onPageMuted, fontFamily: fonts.medium }]}>
            {access ? 'No messages right now.' : 'Turn on notification access in Settings to see your messages here.'}
          </Text>
        ) : null}
        {chats.map((chat) => (
          <ChatCard key={chat.key} chat={chat} />
        ))}
      </ScrollView>
    </View>
  );
}

const ChatCard = memo(function ChatCard({ chat }: { chat: NativeMessageNotification }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const [reply, setReply] = useState('');
  const [sent, setSent] = useState(false);
  const name = chat.title ?? chat.appLabel;

  const finish = (dir: 'clear' | 'queue') => {
    haptics.step();
    if (dir === 'queue') queueMessage(chat);
    clearChatLocal(chat.key, dir === 'clear');
  };

  const pan = Gesture.Pan()
    .activeOffsetX([-14, 14])
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      x.value = e.translationX;
    })
    .onEnd((e) => {
      if (Math.abs(e.translationX) > COMMIT_PX) {
        const dir = e.translationX > 0 ? 'clear' : 'queue';
        x.value = withTiming(Math.sign(e.translationX) * width, { duration: 180 }, (done) => {
          if (done) runOnJS(finish)(dir);
        });
      } else {
        x.value = withSpring(0, SPRING);
      }
    });

  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const clearHint = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, x.value / COMMIT_PX)) }));
  const queueHint = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, -x.value / COMMIT_PX)) }));

  const send = async () => {
    const text = reply.trim();
    if (!text) return;
    setReply('');
    haptics.step();
    if (await replyToNotification(chat.key, text)) setSent(true);
    else haptics.error();
  };

  return (
    <View>
      <Animated.View style={[styles.hint, styles.hintLeft, clearHint]} pointerEvents="none">
        <Trash2 size={22} color={colors.onPage} />
      </Animated.View>
      <Animated.View style={[styles.hint, styles.hintRight, queueHint]} pointerEvents="none">
        <Clock size={22} color={colors.onPage} />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={cardStyle}>
          <Surface material="card" radius={26} style={styles.card}>
            <View style={styles.top}>
              {chat.iconUri ? (
                <Image source={{ uri: chat.iconUri }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.initial, { backgroundColor: colors.accent }]}>
                  <Text style={[styles.initialText, { color: colors.backgroundSolid, fontFamily: fonts.heavy }]}>{name.slice(0, 1).toUpperCase()}</Text>
                </View>
              )}
              <Pressable
                style={styles.who}
                onPress={() => {
                  void openNotification(chat.key);
                  useMessagesStore.getState().setOpen(false);
                }}
              >
                <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={[styles.app, { color: colors.textFaint, fontFamily: fonts.regular }]}>{chat.appLabel}</Text>
              </Pressable>
            </View>

            <View style={styles.messages}>
              {chat.messages.slice(-4).map((m, i) => (
                <View key={`${m.time}-${i}`} style={styles.message}>
                  {chat.isGroup && m.sender ? (
                    <Text style={[styles.sender, { color: colors.textMuted, fontFamily: fonts.semibold }]}>{m.sender}</Text>
                  ) : null}
                  {m.text ? <Text style={[styles.text, { color: colors.text, fontFamily: fonts.regular }]}>{m.text}</Text> : null}
                  {m.mime ? <Attachment mime={m.mime} uri={m.uri} /> : null}
                </View>
              ))}
            </View>

            {chat.actions.length > 0 ? (
              <View style={styles.actions}>
                {chat.actions.map((a) => (
                  <PressableSurface
                    key={a.index}
                    material="inset"
                    radius={16}
                    style={styles.action}
                    onPress={() => {
                      haptics.step();
                      void invokeNotificationAction(chat.key, a.index);
                    }}
                  >
                    <Text style={[styles.actionText, { color: colors.text, fontFamily: fonts.medium }]}>{a.title}</Text>
                  </PressableSurface>
                ))}
              </View>
            ) : null}

            {chat.canReply ? (
              <Surface material="inset" radius={20} style={styles.replyRow}>
                <TextInput
                  value={reply}
                  onChangeText={(t) => {
                    setReply(t);
                    setSent(false);
                  }}
                  placeholder={sent ? 'Sent' : 'Reply'}
                  placeholderTextColor={colors.textFaint}
                  onSubmitEditing={() => void send()}
                  returnKeyType="send"
                  style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
                />
                <Pressable hitSlop={8} onPress={() => void send()}>
                  <Send size={20} color={reply.trim() ? colors.accent : colors.textFaint} />
                </Pressable>
              </Surface>
            ) : null}
          </Surface>
        </Animated.View>
      </GestureDetector>
    </View>
  );
});

/** Cleared: gone from the pane and the shade. Queued: gone from the pane only (the notification stays so a tap can open it). */
function clearChatLocal(key: string, fromShade: boolean) {
  if (fromShade) clearChat(key);
  else useMessagesStore.setState((s) => ({ chats: s.chats.filter((c) => c.key !== key) }));
}

function Attachment({ mime, uri }: { mime: string; uri: string | null }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [failed, setFailed] = useState(false);
  if (mime.startsWith('image/') && uri && !failed) {
    return <Image source={{ uri }} style={styles.image} resizeMode="cover" onError={() => setFailed(true)} />;
  }
  return (
    <Text style={[styles.attach, { color: colors.textMuted, fontFamily: fonts.medium }]}>{attachmentLabel(mime)}</Text>
  );
}

const styles = StyleSheet.create({
  pane: { flex: 1 },
  list: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 14, gap: 12 },
  empty: { textAlign: 'center', fontSize: 15, paddingVertical: 24 },
  hint: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 22 },
  hintLeft: { left: 0 },
  hintRight: { right: 0 },
  card: { padding: 14, gap: 10 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  initial: { alignItems: 'center', justifyContent: 'center' },
  initialText: { fontSize: 19 },
  who: { flex: 1 },
  name: { fontSize: 16 },
  app: { fontSize: 12 },
  messages: { gap: 6 },
  message: { gap: 2 },
  sender: { fontSize: 12 },
  text: { fontSize: 15, lineHeight: 21 },
  image: { width: '100%', height: 180, borderRadius: 14, marginTop: 4 },
  attach: { fontSize: 13 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { paddingHorizontal: 14, height: 34, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: 13 },
  replyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: 44 },
  input: { flex: 1, fontSize: 15, padding: 0 },
});
