import * as Clipboard from 'expo-clipboard';
import { ChevronRight, Image as ImageIcon, Mic, Paperclip, Send, Video } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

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

/** How far the finger travels (px) to bring the next card all the way to the front. */
const PER_CARD = 90;
/** How high a card lifts as it is swiped, before it slips back behind the stack. */
const LIFT_PX = 44;
/** A soft spring that settles without bouncing back across a card (that would flick a card in and out), so the next swipe can start at once. */
const SPRING = { duration: 600, dampingRatio: 0.9, overshootClamping: true };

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
  // How many cards have been swiped past, as a continuous number: 2.4 is a card and a bit. Never reset, so swiping can go on for ever.
  const progress = useSharedValue(0);
  const [base, setBase] = useState(0);

  const wantsShade = !off.includes('messages') || !off.includes('codes') || !off.includes('parcels') || !off.includes('calls') || (!off.includes('apps') && glanceApps.length > 0);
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
  // Only three cards exist: the one in front and the two behind it. The one arriving at the back fades in as it mounts.
  useAnimatedReaction(
    () => Math.max(0, Math.floor(progress.value + 0.001)),
    (now, before) => {
      if (now !== before) runOnJS(setBase)(now);
    },
  );

  const tick = () => haptics.step();
  const startAt = useSharedValue(0);
  const swipe = Gesture.Pan()
    .enabled(count > 1)
    .activeOffsetY(-12)
    .failOffsetX([-24, 24])
    .onStart(() => {
      // Caught mid-spring: carry on from where the stack is.
      cancelAnimation(progress);
      startAt.value = progress.value;
    })
    .onUpdate((e) => {
      progress.value = startAt.value + Math.min(1.3, Math.max(0, -e.translationY) / PER_CARD);
    })
    .onEnd((e) => {
      const rest = Math.round(startAt.value);
      const go = e.translationY < -40 || e.velocityY < -500;
      if (go) runOnJS(tick)();
      progress.value = withSpring(go ? rest + 1 : rest, { ...SPRING, velocity: -e.velocityY / PER_CARD });
    });

  if (!count || paneOpen) return null;
  return (
    <GestureDetector gesture={swipe}>
      <View style={styles.wrap}>
        {[base, base + 1, base + 2].map((k) => (
          <StackCard key={k} k={k} progress={progress} item={items[k % count]} count={count} front={k === base} />
        ))}
      </View>
    </GestureDetector>
  );
}

/**
 * One card of the stack, placed by how far it is from the front (d): 0 in front, 1 just behind and 2 behind that (each smaller and
 * fainter, text hidden), and below 0 a card swiped away, which lifts, then shrinks and slips behind the new front as it fades.
 */
function StackCard({ k, progress, item, count, front }: { k: number; progress: SharedValue<number>; item: GlanceItem; count: number; front: boolean }) {
  // A card that mounts behind the front (the next one, once a swipe lands) fades in rather than popping.
  const shown = useSharedValue(front ? 1 : 0);
  useEffect(() => {
    shown.value = withTiming(1, { duration: 220 });
  }, [shown]);
  const style = useAnimatedStyle(() => {
    const d = k - progress.value;
    if (d >= 0) {
      // Each step back: a little lower, smaller and fainter. Past the second card it fades out entirely.
      const e = Math.min(d, 2);
      return {
        zIndex: 2 - Math.min(2, Math.floor(d + 0.5)),
        opacity: (d <= 1 ? 1 - 0.45 * d : d <= 2 ? 0.55 - 0.25 * (d - 1) : Math.max(0, 0.3 * (3 - d))) * shown.value,
        transform: [{ translateY: 7 * e }, { scale: 1 - 0.07 * e }],
      };
    }
    const p = Math.min(1, -d);
    return {
      zIndex: p < 0.5 ? 3 : 0,
      opacity: 1 - p,
      transform: [{ translateY: -LIFT_PX * Math.sin(Math.PI * p) + 10 * p }, { scale: 1 - 0.14 * p }],
    };
  });
  // Text and buttons appear as the card arrives at the front.
  const fade = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - Math.max(0, k - progress.value)) }));
  return (
    <Animated.View style={[front ? null : StyleSheet.absoluteFill, style]} pointerEvents={front ? 'auto' : 'none'}>
      {item.chat ? <StripCard chat={item.chat} count={count} fade={fade} fill={!front} /> : <GlanceCard item={item} count={count} fade={fade} fill={!front} />}
    </Animated.View>
  );
}

/** Anything but a chat: an icon, a headline, one line under it. */
function GlanceCard({ item, count, fade, fill }: { item: GlanceItem; count?: number; fade?: ComponentProps<typeof Animated.View>['style']; fill?: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const Icon = item.Icon;
  return (
    <Surface material="card" radius={18} style={[styles.card, fill ? styles.fill : null]}>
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
          <Animated.View style={[styles.text, fade]}>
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

const INITIAL_HUES = ['#e07a3f', '#3f8fe0', '#8a63d2', '#2fa37a', '#d65a8a', '#c9a227'];

/** A chat's picture, else its first letter on a colour of its own - never the app's icon, which every chat from that app would share. */
function ChatAvatar({ chat }: { chat: NativeMessageNotification }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (chat.iconUri) return <Image source={chatPicture(chat.iconUri)} style={styles.avatar} />;
  const name = chat.title ?? chat.appLabel;
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <View style={[styles.avatar, styles.initial, { backgroundColor: INITIAL_HUES[hash % INITIAL_HUES.length] }]}>
      <Text style={[styles.initialText, { color: colors.backgroundSolid, fontFamily: fonts.heavy }]}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

function StripCard({ chat, count, fade, fill }: { chat: NativeMessageNotification; count: number; fade?: ComponentProps<typeof Animated.View>['style']; fill?: boolean }) {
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
    // Only the card being replied on holds the page up.
    if (active.value) messagesVeil.lift.value = 0;
  }, [active]);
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
    <Surface material="card" radius={18} style={[styles.card, fill ? styles.fill : null]}>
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
          <Animated.View style={[styles.text, fade]}>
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
          </Animated.View>
        </Pressable>
        <Animated.View style={[styles.trailing, fade]}>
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
        </Animated.View>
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
  trailing: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 13 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  msg: { fontSize: 12, flexShrink: 1 },
  appIcon: { width: 20, height: 20, borderRadius: 6 },
  reply: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, paddingHorizontal: 10, height: 34 },
  input: { flex: 1, fontSize: 14, padding: 0 },
});
