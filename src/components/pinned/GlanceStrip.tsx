import { ChevronRight, ChevronUp, Image as ImageIcon, Mic, Paperclip, Send, Video } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Image, LayoutAnimation, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { PageId } from '@/consts/pages';
import { usePagerGesture } from '@/context/PagerGestureContext';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { messagesVeil, useMessagesStore } from '@/data/messagesStore';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useRootStore } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { type GlanceItem } from '@/glance/sources';
import { dismissGlance, glanceSig, useDismissed } from '@/glance/dismissed';
import { useGlanceItems } from '@/glance/useGlanceItems';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { ExpandVeil } from '@/root/ExpandVeil';
import { MediaPlayer } from '@/root/live/MediaPlayer';
import { LiveNotificationView, LiveProgressBar } from '@/root/live/LiveNotificationView';
import { BoxedFigures } from '@/root/widgets/commute/BoxedTime';
import { launchApp } from '@/native/apps';
import { chatPicture, openNotification, replyToNotification, type NativeMessageNotification } from '@/native/notifications';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** k modulo count, for any whole k (the stack goes round in both directions). */
const wrap = (k: number, count: number) => ((k % count) + count) % count;

/** How far the finger travels (px) to bring the next card all the way to the front. */
const PER_CARD = 90;
/** How high a card lifts as it is swiped, before it slips back behind the stack. */
const LIFT_PX = 44;
/** A soft spring that settles without bouncing back across a card (that would flick a card in and out), so the next swipe can start at once. */
/** How far (px) the front card is dragged right before it is fully faded. */
const SLIDE_FADE = 220;
/** A gentle drag must go this far to send the card away; a flick needs this much speed (px/s). */
const SLIDE_AT = 90;
const SLIDE_FLICK = 800;
const SPRING = { duration: 600, dampingRatio: 0.9, overshootClamping: true };

/**
 * At a Glance on Tiles (Settings → At a Glance): one slim card for what matters now - a chat, a verification code, a parcel,
 * rain on the way, the leave alert... each source can be switched off. Swipe up and the card below rises into place, swipe down to go back (swipe right to dismiss one) while a
 * smaller card behind hints there is more. Chats can be replied to right here. Read live; nothing is saved.
 */
export function GlanceStrip() {
  const paneOpen = useMessagesStore((s) => s.open);
  const all = useGlanceItems(!paneOpen);
  // Swiped away (here or on the shelf): gone until it changes or the launcher restarts.
  const dismissed = useDismissed((s) => s.sigs);
  const items = useMemo(() => all.filter((it) => !dismissed.includes(glanceSig(it))), [all, dismissed]);
  // How many cards have been swiped past, as a continuous number: 2.4 is a card and a bit. Never reset, so swiping can go on for ever.
  const progress = useSharedValue(0);
  const [base, setBase] = useState(0);
  const count = items.length;
  // Only three cards exist: the one in front and the two behind it. The one arriving at the back fades in as it mounts.
  useAnimatedReaction(
    () => Math.floor(progress.value + 0.001),
    (now, before) => {
      if (now !== before) runOnJS(setBase)(now);
    },
  );

  // The front card opened out: the whole strip widens, and the frost veil plays over it as it opens or closes.
  const [open, setOpen] = useState(false);
  const [veilRun, setVeilRun] = useState(0);
  const toggle = () => {
    haptics.step();
    LayoutAnimation.configureNext(LayoutAnimation.create(260, 'easeInEaseOut', 'opacity'));
    setVeilRun((n) => n + 1);
    setOpen((o) => !o);
  };
  // A different card in front (swiped past, or dismissed) closes it.
  useEffect(() => {
    LayoutAnimation.configureNext(LayoutAnimation.create(260, 'easeInEaseOut', 'opacity'));
    setOpen(false);
  }, [base, count]);
  // The cards behind keep the closed card's height while the front one is open (only the front opens out).
  const [slimH, setSlimH] = useState<number | null>(null);

  const tick = () => haptics.step();
  const dismiss = () => {
    haptics.step();
    const front = items[wrap(base, count)];
    if (front) dismissGlance(front);
  };
  const startAt = useSharedValue(0);
  // The front card dragged to the right (fading as it goes) to dismiss it.
  const drop = useSharedValue(0);
  const { width: screenW } = useWindowDimensions();
  // The dismissed card is gone and the next is in front: bring the front back to rest.
  useEffect(() => {
    drop.value = 0;
  }, [dismissed, drop]);
  // Up: the next card. Down: the previous one, the same motion in reverse (the front card slips to the back).
  const swipe = Gesture.Pan()
    .enabled(count > 0)
    .activeOffsetY([-12, 12])
    .failOffsetX([-24, 24])
    .onStart(() => {
      // Caught mid-spring: carry on from where the stack is.
      cancelAnimation(progress);
      startAt.value = progress.value;
    })
    .onUpdate((e) => {
      progress.value = startAt.value + (count > 1 ? Math.min(1.3, Math.max(-1.3, -e.translationY / PER_CARD)) : 0);
    })
    .onEnd((e) => {
      const rest = Math.round(startAt.value);
      const next = count > 1 && (e.translationY < -40 || e.velocityY < -500);
      const back = count > 1 && !next && (e.translationY > 40 || e.velocityY > 500);
      if (next || back) runOnJS(tick)();
      progress.value = withSpring(next ? rest + 1 : back ? rest - 1 : rest, { ...SPRING, velocity: -e.velocityY / PER_CARD });
    });
  // Right: dismiss, as on the At a Glance page. Only rightward, and it holds the pager back, so a swipe left on the card still pages
  // to the Drawer and a swipe right anywhere off the card still pages to Root.
  const pager = usePagerGesture();
  let slide = Gesture.Pan()
    .enabled(count > 0)
    .activeOffsetX(14)
    .failOffsetX(-14)
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      drop.value = Math.max(0, e.translationX);
    })
    .onEnd((e) => {
      if (e.translationX > SLIDE_AT || e.velocityX > SLIDE_FLICK) {
        drop.value = withTiming(screenW, { duration: 180 }, (done) => {
          if (done) runOnJS(dismiss)();
        });
      } else {
        drop.value = withSpring(0, SPRING);
      }
    });
  if (pager) slide = slide.blocksExternalGesture(pager);
  const gesture = Gesture.Race(slide, swipe);

  if (!count || paneOpen) return null;
  return (
    <GestureDetector gesture={gesture}>
      <View style={styles.wrap} onLayout={(e) => !open && setSlimH(e.nativeEvent.layout.height)}>
        {[base, base + 1, base + 2].slice(0, Math.min(3, count)).map((k) => (
          <StackCard key={k} k={k} progress={progress} drop={drop} item={items[wrap(k, count)]} count={count} front={k === base} open={open && k === base} onToggle={toggle} veilRun={veilRun} slimH={slimH} />
        ))}
      </View>
    </GestureDetector>
  );
}

/**
 * One card of the stack, placed by how far it is from the front (d): 0 in front, 1 just behind and 2 behind that (each smaller and
 * fainter, text hidden), and below 0 a card swiped away, which lifts, then shrinks and slips behind the new front as it fades.
 */
function StackCard({ k, progress, drop, item, count, front, open, onToggle: toggle, veilRun, slimH }: { k: number; progress: SharedValue<number>; drop: SharedValue<number>; item: GlanceItem; count: number; front: boolean; open: boolean; onToggle: () => void; veilRun: number; slimH: number | null }) {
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
      // Dragged right to dismiss: it follows the finger and fades.
      const dr = front ? Math.min(1, drop.value / SLIDE_FADE) : 0;
      const dx = front ? drop.value : 0;
      return {
        zIndex: 2 - Math.min(2, Math.floor(d + 0.5)),
        opacity: (d <= 1 ? 1 - 0.45 * d : d <= 2 ? 0.55 - 0.25 * (d - 1) : Math.max(0, 0.3 * (3 - d))) * shown.value * (1 - dr),
        transform: [{ translateX: dx }, { translateY: 7 * e }, { scale: 1 - 0.07 * e }],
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
    <Animated.View style={[front ? (open ? styles.wide : null) : [StyleSheet.absoluteFill, slimH ? { height: slimH } : null], style]} pointerEvents={front ? 'auto' : 'none'}>
      {item.live && front && open ? <LiveFullCard item={item} onClose={toggle} /> : item.media && front && open ? <MediaFullCard item={item} onClose={toggle} /> : item.chat ? <StripCard chat={item.chat} count={count} fade={fade} fill={!front} /> : <GlanceCard item={item} count={count} fade={fade} fill={!front} open={open} onToggle={toggle} />}
      {front ? (
        <View pointerEvents="none" style={styles.veilClip}>
          <ExpandVeil run={veilRun} expanding={open} />
        </View>
      ) : null}
    </Animated.View>
  );
}

/** Hold a card: go to the At a Glance listing, where everything is laid out. */
function showListing() {
  haptics.grow();
  useMessagesStore.getState().setOpen(true);
}

/** Hold the now-playing card: go to the Media card in Root (adding one if there is none). */
function goToMediaCard() {
  haptics.grow();
  const store = useRootStore.getState();
  const id = store.cards.find((c) => c.type === 'media')?.id ?? store.addCard('media');
  store.setFocusCard(id);
  useUiStore.getState().setCurrentPage(PageId.Root);
}

/** What is playing, opened out: the Media card's player (cover, controls, seek bar; its arrow shows the lyrics), a chevron to close. */
function MediaFullCard({ item, onClose }: { item: GlanceItem; onClose: () => void }) {
  const colors = useColors();
  const [lyrics, setLyrics] = useState(false);
  const card = useRootStore((s) => s.cards.find((c) => c.type === 'media'));
  const updateCardData = useRootStore((s) => s.updateCardData);
  if (!item.media) return null;
  const data = (card?.data ?? {}) as { autoLyrics?: boolean; autoLyricsApps?: string[] };
  const apps = data.autoLyricsApps ?? [];
  return (
    <Surface material="card" radius={18} style={styles.mediaCard}>
      <Pressable hitSlop={12} style={styles.grab} onPress={onClose}>
        <ChevronUp size={18} color={colors.textMuted} />
      </Pressable>
      <MediaPlayer
        session={item.media}
        expanded={lyrics}
        autoLyrics={!!data.autoLyrics || apps.includes(item.media.packageName)}
        onAllowApp={() => {
          if (card && item.media) updateCardData(card.id, { autoLyricsApps: [...apps.filter((pkg) => pkg !== item.media!.packageName), item.media.packageName] });
        }}
        onToggleExpanded={() => {
          LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
          setLyrics((v) => !v);
        }}
      />
    </Surface>
  );
}

/** A live notification in front: the whole card (title, text, buttons), its progress bar running along the bottom edge. */
function LiveFullCard({ item, onClose }: { item: GlanceItem; onClose: () => void }) {
  const colors = useColors();
  if (!item.live) return null;
  return (
    <Surface material="card" radius={18} style={styles.liveCard}>
      <LiveNotificationView item={item.live} barBelow />
      <Pressable hitSlop={12} style={styles.collapse} onPress={onClose}>
        <ChevronUp size={18} color={colors.textMuted} />
      </Pressable>
      <View style={styles.bottomBar} pointerEvents="none">
        <LiveProgressBar item={item.live} />
      </View>
    </Surface>
  );
}

/** Anything but a chat: an icon, a headline, one line under it. */
function GlanceCard({ item, count, fade, fill, open, onToggle }: { item: GlanceItem; count?: number; fade?: ComponentProps<typeof Animated.View>['style']; fill?: boolean; open?: boolean; onToggle?: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const Icon = item.Icon;
  // Worth opening: a live one, one with something to do, or text too long for a line.
  const expandable = !!onToggle && !!(item.live || item.media || item.onPress || (item.text && item.text.length > 30));
  return (
    <Surface material="card" radius={18} style={[styles.card, fill ? styles.fill : null, item.live ? styles.clip : null]}>
      <Pressable style={styles.row} onPress={expandable ? onToggle : undefined} onLongPress={item.media ? goToMediaCard : showListing}>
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
            {item.code ? (
              <View style={styles.line}>
                <BoxedFigures text={item.code} ink={colors.accent} size="small" />
              </View>
            ) : (
              <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={open ? 3 : 1}>
                {item.title}
                {count && count > 1 ? <Text style={{ color: colors.textFaint, fontFamily: fonts.medium }}>{`  +${count - 1}`}</Text> : null}
              </Text>
            )}
            {item.text ? (
              <Text style={[styles.msg, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={open ? undefined : 1}>
                {item.text}
              </Text>
            ) : null}
          </Animated.View>
      </Pressable>
      {open && item.onPress ? (
        <Pressable
          style={[styles.openBtn, { backgroundColor: colors.accent }]}
          onPress={() => {
            haptics.step();
            item.onPress?.();
          }}
        >
          <Text style={[styles.openLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]}>{item.source === 'codes' ? 'Copy code' : 'Open'}</Text>
        </Pressable>
      ) : null}
      {item.live ? (
        <View style={styles.bottomBar} pointerEvents="none">
          <LiveProgressBar item={item.live} />
        </View>
      ) : null}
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
          onLongPress={showListing}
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
  // Opened, the front card reaches 94% of the screen width (the strip is 80%: 7% more each side of it, as a share of the strip).
  wide: { marginHorizontal: '-8.75%' },
  veilClip: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 18, overflow: 'hidden' },
  fill: { flex: 1 },
  clip: { overflow: 'hidden' },
  mediaCard: { paddingHorizontal: 14, paddingTop: 26, paddingBottom: 14 },
  grab: { position: 'absolute', top: 6, alignSelf: 'center' },
  collapse: { position: 'absolute', top: 10, right: 10 },
  openBtn: { marginTop: 8, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  openLabel: { fontSize: 13 },
  liveCard: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 16, overflow: 'hidden' },
  // Flush with the card's bottom edge; the card's rounded corners clip its ends.
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0 },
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
