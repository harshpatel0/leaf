import { ChevronRight, Image as ImageIcon, Mic, Paperclip, Send, Video } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { PageId } from '@/consts/pages';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { messagesVeil, useMessagesStore } from '@/data/messagesStore';
import { useUiStore } from '@/data/uiStore';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { launchApp } from '@/native/apps';
import { onNotificationsChanged, openNotification, replyToNotification, type NativeMessageNotification } from '@/native/notifications';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

const SPRING = { duration: 420, dampingRatio: 0.9 };
const SWAP_PX = 36;

/**
 * A slim message card on Tiles (Settings → Conversations): the newest chat's picture, name and message on one line, an
 * attachment as just an icon. Tap it to reply right there; the arrow opens the Messages pane; the app icon opens the app.
 * Swipe up to swap it for the next chat, like One UI's live notification cards. Read live from the shade - nothing is saved.
 */
export function MessageStrip() {
  const chats = useMessagesStore((s) => s.chats);
  const active = useAppActive();
  const onTiles = useUiStore((s) => s.settledPage === PageId.Tiles);
  const paneOpen = useMessagesStore((s) => s.open);
  const [turn, setTurn] = useState(0);
  const y = useSharedValue(0);
  const fade = useSharedValue(1);

  // Keep it current while Tiles is showing (the pane does its own while it's open).
  useEffect(() => {
    if (!active || !onTiles) return;
    void useMessagesStore.getState().refresh();
    return onNotificationsChanged(() => void useMessagesStore.getState().refresh());
  }, [active, onTiles]);

  // Newest first.
  const ordered = [...chats].reverse();
  const count = ordered.length;
  const index = count ? turn % count : 0;
  const chat = ordered[index];
  const behind = count > 1 ? ordered[(index + 1) % count] : null;

  const next = () => {
    haptics.step();
    setTurn((t) => t + 1);
    // The next one rises into place from just below.
    y.value = SWAP_PX;
    fade.value = 0;
    y.value = withSpring(0, SPRING);
    fade.value = withTiming(1, { duration: 200 });
  };
  const swipe = Gesture.Pan()
    .activeOffsetY(-12)
    .failOffsetX([-24, 24])
    .onUpdate((e) => {
      y.value = Math.min(0, e.translationY * 0.6);
    })
    .onEnd((e) => {
      if (count > 1 && (e.translationY < -30 || e.velocityY < -500)) {
        y.value = withTiming(-SWAP_PX, { duration: 140 });
        fade.value = withTiming(0, { duration: 140 }, (done) => {
          if (done) runOnJS(next)();
        });
      } else {
        y.value = withSpring(0, SPRING);
      }
    });
  const style = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateY: y.value }] }));

  if (!chat || paneOpen) return null;
  return (
    <View style={styles.wrap}>
      {behind ? <View style={styles.peek} pointerEvents="none" /> : null}
      <GestureDetector gesture={swipe}>
        <Animated.View style={style}>
          <StripCard key={chat.key} chat={chat} count={count} />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

function StripCard({ chat, count }: { chat: NativeMessageNotification; count: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const appIcon = useInstalledAppsStore((s) => s.apps.find((app) => app.packageName === chat.packageName)?.iconUri ?? null);
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState('');
  // Replying: the page lifts so this card sits just above the keyboard.
  const { height: windowH } = useWindowDimensions();
  const { height: keyboard } = useReanimatedKeyboardAnimation();
  const cardRef = useRef<View>(null);
  const bottom = useSharedValue(0);
  const active = useSharedValue(0);
  const measure = () =>
    cardRef.current?.measureInWindow((_x, y, _w, h) => {
      // Measured where it sits now, lift included: take the lift back out.
      bottom.value = y + h + messagesVeil.lift.value;
    });
  useEffect(() => {
    active.value = replying ? 1 : 0;
    if (replying) measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replying]);
  useEffect(() => () => {
    messagesVeil.lift.value = 0;
  }, []);
  useAnimatedReaction(
    () => (active.value ? Math.max(0, bottom.value + 12 - (windowH + keyboard.value)) : 0),
    (lift) => {
      messagesVeil.lift.value = lift;
    },
  );
  const name = chat.title ?? chat.appLabel;
  const last = chat.messages[chat.messages.length - 1];

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    haptics.step();
    if (await replyToNotification(chat.key, body)) setReplying(false);
    else haptics.error();
  };

  return (
    <Surface material="card" radius={18} style={styles.card}>
      <View ref={cardRef} collapsable={false} onLayout={() => replying && measure()}>
      <View style={styles.row}>
        <Pressable
          style={styles.main}
          onPress={() => {
            haptics.step();
            if (chat.canReply) setReplying((r) => !r);
            else void openNotification(chat.key);
          }}
        >
          {chat.iconUri ? (
            <Image source={{ uri: chat.iconUri }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.initial, { backgroundColor: colors.accent }]}>
              <Text style={[styles.initialText, { color: colors.backgroundSolid, fontFamily: fonts.heavy }]}>{name.slice(0, 1).toUpperCase()}</Text>
            </View>
          )}
          <View style={styles.text}>
            <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
              {name}
              {count > 1 ? <Text style={{ color: colors.textFaint, fontFamily: fonts.medium }}>{`  +${count - 1}`}</Text> : null}
            </Text>
            <View style={styles.line}>
              {last?.mime ? attachmentIcon(last.mime, colors.textMuted) : null}
              {last?.text ? (
                <Text style={[styles.msg, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={1}>
                  {last.text}
                </Text>
              ) : null}
            </View>
          </View>
        </Pressable>
        <Pressable
          hitSlop={8}
          onPress={() => {
            haptics.step();
            launchApp(chat.packageName);
          }}
        >
          {appIcon ? <Image source={{ uri: appIcon }} style={styles.appIcon} /> : <Paperclip size={18} color={colors.textMuted} />}
        </Pressable>
        <Pressable
          hitSlop={10}
          onPress={() => {
            haptics.grow();
            useMessagesStore.getState().setOpen(true);
          }}
        >
          <ChevronRight size={18} color={colors.textMuted} />
        </Pressable>
      </View>
      {replying ? (
        <Surface material="inset" radius={16} style={styles.reply}>
          <TextInput
            autoFocus
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => void send()}
            onBlur={() => setReplying(false)}
            returnKeyType="send"
            placeholder="Reply"
            placeholderTextColor={colors.textFaint}
            style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
          />
          <Pressable hitSlop={8} onPress={() => void send()}>
            <Send size={19} color={text.trim() ? colors.accent : colors.textFaint} />
          </Pressable>
        </Surface>
      ) : null}
      </View>
    </Surface>
  );
}

function attachmentIcon(mime: string, color: string) {
  if (mime.startsWith('image/')) return <ImageIcon size={14} color={color} />;
  if (mime.startsWith('video/')) return <Video size={14} color={color} />;
  if (mime.startsWith('audio/')) return <Mic size={14} color={color} />;
  return <Paperclip size={14} color={color} />;
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 8, width: '80%', alignSelf: 'center' },
  // A hint of the next card behind this one.
  peek: { position: 'absolute', left: 12, right: 12, bottom: -4, height: 24, borderRadius: 14, backgroundColor: 'rgba(128,128,128,0.22)' },
  card: { paddingHorizontal: 10, paddingVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 28, height: 28, borderRadius: 14 },
  initial: { alignItems: 'center', justifyContent: 'center' },
  initialText: { fontSize: 13 },
  text: { flex: 1 },
  name: { fontSize: 13 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  msg: { fontSize: 12, flexShrink: 1 },
  appIcon: { width: 20, height: 20, borderRadius: 6 },
  reply: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, paddingHorizontal: 10, height: 34 },
  input: { flex: 1, fontSize: 14, padding: 0 },
});
