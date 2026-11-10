import * as Clipboard from 'expo-clipboard';
import { ChevronRight, Image as ImageIcon, Mic, Paperclip, Send, Video } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { PageId } from '@/consts/pages';
import { messagesVeil, useMessagesStore } from '@/data/messagesStore';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useRootStore } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useAppActive } from '@/hooks/useAppActive';
import { buildGlance, type GlanceItem } from '@/glance/sources';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { launchApp } from '@/native/apps';
import { chatPicture, getActiveNotifications, onNotificationsChanged, openNotification, replyToNotification, type NativeActiveNotification, type NativeMessageNotification } from '@/native/notifications';
import { refreshCalendarCache, useCalendarCache } from '@/root/widgets/calendar/upcoming';
import { toast } from '@/ui/toast';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** Slow and bouncy: the swipe overshoots and wobbles into place. */
const SPRING = { duration: 900, dampingRatio: 0.45 };
/** How far the front card is pulled up (px) for the one behind to be fully in front. */
const SWAP_PX = 44;
const SOLID = { opacity: 1 };

/**
 * At a Glance on Tiles (Settings → At a Glance): one slim card for what matters now - a chat, a verification code, a parcel,
 * rain on the way, the leave alert... each source can be switched off. Swipe up and the card below rises into place while a
 * smaller card behind hints there is more. Chats can be replied to right here. Read live; nothing is saved.
 */
export function GlanceStrip() {
  const chats = useMessagesStore((s) => s.chats);
  const cards = useRootStore((s) => s.cards);
  const events = useCalendarCache((s) => s.events);
  const off = useUiStore((s) => s.glanceOff);
  const glanceApps = useUiStore((s) => s.glanceApps);
  const installed = useInstalledAppsStore((s) => s.apps);
  const active = useAppActive();
  const onTiles = useUiStore((s) => s.settledPage === PageId.Tiles);
  const paneOpen = useMessagesStore((s) => s.open);
  const now = useNow();
  const [notifs, setNotifs] = useState<NativeActiveNotification[]>([]);
  const [turn, setTurn] = useState(0);
  const y = useSharedValue(0);

  const wantsShade = !off.includes('messages') || !off.includes('codes') || !off.includes('parcels') || (!off.includes('apps') && glanceApps.length > 0);
  const wantsCalendar = !off.includes('calendar');
  const hiddenCalendars = (cards.find((c) => c.type === 'calendar')?.data as { hiddenCalendarIds?: string[] } | undefined)?.hiddenCalendarIds;
  // Keep the shade's notifications current while Tiles is showing (the pane does its own while it's open).
  useEffect(() => {
    if (!active || !onTiles || !wantsShade) return;
    const load = () => {
      void useMessagesStore.getState().refresh();
      void getActiveNotifications().then(setNotifs);
    };
    load();
    return onNotificationsChanged(load);
  }, [active, onTiles, wantsShade]);
  useEffect(() => {
    if (active && onTiles && wantsCalendar) void refreshCalendarCache(hiddenCalendars ?? []);
  }, [active, onTiles, wantsCalendar, hiddenCalendars, now]);

  const items = useMemo(
    () =>
      buildGlance({
        now,
        off,
        cards,
        events,
        notifs,
        chats,
        apps: glanceApps,
        appInfo: (pkg) => {
          const app = installed.find((a) => a.packageName === pkg);
          return { label: app?.label ?? pkg, iconUri: app?.iconUri ?? null };
        },
        copy: (code) => {
          haptics.step();
          void Clipboard.setStringAsync(code);
          toast('Code copied');
        },
        open: (key) => void openNotification(key),
      }),
    [now, off, cards, events, notifs, chats, glanceApps, installed],
  );
  const count = items.length;
  const index = count ? turn % count : 0;
  const item = items[index];
  const behind = count > 1 ? items[(index + 1) % count] : null;

  // The card that was just swiped away, still sinking behind the stack.
  const [leaving, setLeaving] = useState<GlanceItem | null>(null);
  const leave = useSharedValue(1);
  const leaveFrom = useSharedValue(0);
  // 1 at rest; the new front starts where the card behind was and rises into place.
  const enter = useSharedValue(1);

  // Commits at release, not when the spring ends: the next swipe can start straight away.
  const commit = (fromY: number) => {
    haptics.step();
    setLeaving(item ?? null);
    leaveFrom.value = fromY;
    leave.value = 0;
    leave.value = withTiming(1, { duration: 380 });
    enter.value = Math.min(1, -fromY / SWAP_PX);
    enter.value = withSpring(1, SPRING);
    y.value = 0;
    setTurn((t) => t + 1);
  };
  const swipe = Gesture.Pan()
    .activeOffsetY(-12)
    .failOffsetX([-24, 24])
    .onUpdate((e) => {
      y.value = count > 1 ? Math.max(-SWAP_PX * 1.3, Math.min(0, e.translationY * 0.8)) : Math.min(0, e.translationY * 0.2);
    })
    .onEnd((e) => {
      if (count > 1 && (e.translationY < -40 || e.velocityY < -500)) runOnJS(commit)(y.value);
      else y.value = withSpring(0, SPRING);
    });
  // 0 at rest, 1 once the card behind has fully taken over.
  const frontStyle = useAnimatedStyle(() => {
    const p = Math.min(1, -y.value / SWAP_PX);
    // enter < 1: this card was the one behind a moment ago.
    const e = enter.value;
    return {
      opacity: (1 - p * 0.85) * (0.55 + 0.45 * Math.min(1, e)),
      transform: [{ translateY: y.value + 7 * (1 - e) }, { scale: (1 - p * 0.04) * (0.9 + 0.1 * e) }],
    };
  });
  const behindStyle = useAnimatedStyle(() => {
    // Not capped at 1: the bounce shows as it grows a little past full size.
    const p = Math.max(0, -y.value / SWAP_PX);
    return { opacity: Math.min(1, 0.55 + 0.45 * p), transform: [{ translateY: 7 * (1 - p) }, { scale: 0.9 + 0.1 * p }] };
  });
  // The swiped-away card: shrinks and slips back behind the stack, fading out.
  const leavingStyle = useAnimatedStyle(() => ({
    opacity: 1 - leave.value,
    transform: [{ translateY: leaveFrom.value * (1 - leave.value) + 10 * leave.value }, { scale: 1 - 0.14 * leave.value }],
  }));
  const behindTextStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, -y.value / SWAP_PX) }));

  if (!item || paneOpen) return null;
  return (
    <View style={styles.wrap}>
      {behind ? (
        <Animated.View style={[StyleSheet.absoluteFill, behindStyle]} pointerEvents="none">
          <GlanceCard item={behind} contentStyle={behindTextStyle} />
        </Animated.View>
      ) : null}
      {leaving ? (
        <Animated.View key={leaving.id} style={[StyleSheet.absoluteFill, leavingStyle]} pointerEvents="none">
          <GlanceCard item={leaving} contentStyle={SOLID} />
        </Animated.View>
      ) : null}
      <GestureDetector gesture={swipe}>
        <Animated.View style={frontStyle}>
          {item.chat ? <StripCard key={item.id} chat={item.chat} count={count} /> : <GlanceCard key={item.id} item={item} count={count} />}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/** Anything but a chat: an icon, a headline, one line under it. */
function GlanceCard({ item, count, contentStyle }: { item: GlanceItem; count?: number; contentStyle?: ComponentProps<typeof Animated.View>['style'] }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const Icon = item.Icon;
  return (
    <Surface material="card" radius={18} style={[styles.card, contentStyle ? styles.fill : null]}>
      <Pressable style={styles.row} disabled={!item.onPress} onPress={item.onPress}>
          {item.chat ? (
            <ChatAvatar chat={item.chat} />
          ) : item.iconUri ? (
            <Image source={{ uri: item.iconUri }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.initial, { backgroundColor: colors.accent }]}>
              <Icon size={15} color={colors.backgroundSolid} />
            </View>
          )}
          <Animated.View style={[styles.text, contentStyle]}>
            <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
              {item.title}
              {count && count > 1 ? <Text style={{ color: colors.textFaint, fontFamily: fonts.medium }}>{`  +${count - 1}`}</Text> : null}
            </Text>
            {item.text ? (
              <Text style={[styles.msg, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={1}>
                {item.text}
              </Text>
            ) : null}
          </Animated.View>
      </Pressable>
    </Surface>
  );
}

/** A chat's picture, else the app's icon, else an initial - the same on the front card and the ones behind it. */
function ChatAvatar({ chat }: { chat: NativeMessageNotification }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const appIcon = useInstalledAppsStore((s) => s.apps.find((app) => app.packageName === chat.packageName)?.iconUri ?? null);
  const source = chat.iconUri ? chatPicture(chat.iconUri) : appIcon ? { uri: appIcon } : null;
  if (source) return <Image source={source} style={styles.avatar} />;
  return (
    <View style={[styles.avatar, styles.initial, { backgroundColor: colors.accent }]}>
      <Text style={[styles.initialText, { color: colors.backgroundSolid, fontFamily: fonts.heavy }]}>{(chat.title ?? chat.appLabel).slice(0, 1).toUpperCase()}</Text>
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
          <ChatAvatar chat={chat} />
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
  wrap: { marginBottom: 14, width: '80%', alignSelf: 'center' },
  fill: { flex: 1 },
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
