import { ChevronRight, ChevronUp, Settings, Image as ImageIcon, Mic, Paperclip, Send, Video } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Image as ExpoImage } from 'expo-image';
import { Image, LayoutAnimation, Pressable, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import { PageId } from '@/consts/pages';
import { usePagerGesture } from '@/context/PagerGestureContext';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { useMessagesStore } from '@/data/messagesStore';
import { ReplyBox, type ReplyOrigin } from '@/components/pinned/ReplyBox';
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
import { LiveNotificationView, LiveProgressBar, ThinBar } from '@/root/live/LiveNotificationView';
import { BoxedFigures } from '@/ui/BoxedTime';
import { launchApp } from '@/native/apps';
import { chatPicture, openNotification, replyToNotification, type NativeMessageNotification } from '@/native/notifications';
import { RideBullet } from '@/transtrack/RideBullet';
import { RideSign, STRIPE } from '@/transtrack/RideSign';
import { followOnRoot } from '@/transtrack/rideView';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** k modulo count, for any whole k (the stack goes round in both directions). */
const wrap = (k: number, count: number) => ((k % count) + count) % count;

/** The opened card's width and height ease on this spring (driven per frame, so the contents follow the frame). */
const GROW_SPRING = { duration: 520, dampingRatio: 0.9 };

/** A card opening or closing grows and shrinks gently (its height eases, the contents fade over it). */
const GROW = {
  duration: 480,
  create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
  update: { type: LayoutAnimation.Types.easeInEaseOut },
  delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
};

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
  // While the front card is changing size, its height must not be taken as the closed height.
  const holdSlim = useRef(false);
  const toggle = () => {
    haptics.step();
    holdSlim.current = true;
    setTimeout(() => {
      holdSlim.current = false;
    }, 800);
    setVeilRun((n) => n + 1);
    setOpen((o) => !o);
  };
  // A different card in front (swiped past, dismissed, or overtaken by newer news) closes it.
  const frontId = count ? items[wrap(base, count)].id : null;
  useEffect(() => {
    LayoutAnimation.configureNext(GROW);
    setOpen(false);
  }, [base, count, frontId]);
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
      <View style={styles.wrap} onLayout={(e) => !open && !holdSlim.current && setSlimH(e.nativeEvent.layout.height)}>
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
  // Opening or closing, the front card's frame eases from its old size to its new one. The wrapper's width (margins) and height are
  // driven here each frame and the card fills it, so the contents follow the frame rather than jumping to the final size first.
  const grow = useSharedValue(open ? 1 : 0);
  const animH = useSharedValue(-1);
  const [resizing, setResizing] = useState(false);
  const natural = useRef(0);
  const waiting = useRef(false);
  useEffect(() => {
    grow.value = withSpring(open ? 1 : 0, GROW_SPRING);
  }, [open, grow]);
  const growStyle = useAnimatedStyle(() => ({
    marginHorizontal: `${-8.75 * grow.value}%`,
    height: animH.value === -1 ? 'auto' : animH.value,
  }));
  const onNatural = (h: number) => {
    if (h <= 0) return;
    natural.current = h;
    if (!waiting.current) return;
    waiting.current = false;
    animH.value = withSpring(h, GROW_SPRING, (done) => {
      if (!done) return;
      animH.value = -1;
      runOnJS(setResizing)(false);
    });
  };
  const toggleHere = () => {
    // Hold the current height; the new contents' measured height then says where it goes.
    if (natural.current > 0) {
      animH.value = natural.current;
      waiting.current = true;
      setResizing(true);
      // Same height either way (no new layout comes): let go.
      setTimeout(() => {
        if (!waiting.current) return;
        waiting.current = false;
        animH.value = -1;
        setResizing(false);
      }, 400);
    }
    toggle();
  };
  // Text and buttons appear as the card arrives at the front.
  const fade = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - Math.max(0, k - progress.value)) }));
  return (
    <Animated.View style={[front ? growStyle : [StyleSheet.absoluteFill, slimH ? { height: slimH } : null], style]} pointerEvents={front ? 'auto' : 'none'}>
      {/* Keyed by chat: a half-typed reply must never carry over to whoever takes this place in the stack. */}
      {item.chat ? <StripCard key={item.chat.key} chat={item.chat} count={count} fade={fade} fill={!front} open={open} onToggle={toggleHere} /> : <GlanceCard item={item} count={count} fade={fade} fill={!front || resizing} open={open} onToggle={toggleHere} onNatural={onNatural} />}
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

/** The cover as the card's background, when the Media card has that on (its Background setting): blurred, under a veil of the card's colour. */
export function useMediaBackdrop(item: GlanceItem): boolean {
  const own = useUiStore((s) => s.glanceMedia.backdrop);
  const cards = useRootStore((s) => !!s.cards.find((c) => c.type === 'media')?.data.backdrop);
  // The cog can set it either way; left alone it follows the Media card in Root.
  return (own ?? cards) && !!item.media?.artUri;
}

export function MediaBackdropFill({ uri }: { uri: string }) {
  const colors = useColors();
  return (
    <View style={styles.veilClip} pointerEvents="none">
      <ExpoImage source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} blurRadius={24} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.backgroundSolid, opacity: 0.3 }]} />
    </View>
  );
}

/** What is playing, opened out: title, artist, the line being sung, previous / play / next and the seek bar; a chevron closes it. */
export function MediaFullBody({ item, onClose }: { item: GlanceItem; onClose?: () => void }) {
  const colors = useColors();
  const card = useRootStore((s) => s.cards.find((c) => c.type === 'media'));
  const updateCardData = useRootStore((s) => s.updateCardData);
  const fonts = useFontFamily();
  const settings = useUiStore((s) => s.glanceMedia);
  const backdropNow = useMediaBackdrop(item);
  const [cog, setCog] = useState(false);
  if (!item.media) return null;
  const data = (card?.data ?? {}) as { autoLyrics?: boolean; autoLyricsApps?: string[] };
  const apps = data.autoLyricsApps ?? [];
  const pkg = item.media.packageName;
  const blocked = settings.lyricsBlocked.includes(pkg);
  const set = useUiStore.getState().setGlanceMedia;
  const toggleCog = () => {
    LayoutAnimation.configureNext(GROW);
    setCog((v) => !v);
  };
  const row = (label: string, hint: string, value: boolean, onChange: (on: boolean) => void) => (
    <View style={styles.cogRow}>
      <View style={styles.cogText}>
        <Text style={[styles.cogLabel, { color: colors.text, fontFamily: fonts.medium }]}>{label}</Text>
        <Text style={[styles.cogHint, { color: colors.textFaint, fontFamily: fonts.regular }]}>{hint}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ false: colors.borderStrong, true: colors.accent }} thumbColor={value ? colors.accentInk : colors.text} />
    </View>
  );
  return (
    <>
      {onClose ? (
        <Pressable hitSlop={12} style={styles.grab} onPress={onClose}>
          <ChevronUp size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}
      <Pressable hitSlop={12} style={styles.cog} onPress={toggleCog} accessibilityLabel="Now playing settings">
        <Settings size={16} color={cog ? colors.accent : colors.textMuted} />
      </Pressable>
      <MediaPlayer
        session={item.media}
        expanded={false}
        glance
        glanceButtons={settings.extraButtons}
        autoLyrics={!blocked && (settings.fetchLyrics || !!data.autoLyrics || apps.includes(pkg))}
        onAllowApp={() => {
          if (card && item.media) updateCardData(card.id, { autoLyricsApps: [...apps.filter((pkg) => pkg !== item.media!.packageName), item.media.packageName] });
        }}
        onToggleExpanded={() => {}}
      />
      {cog ? (
        <View style={styles.cogPanel}>
          {row('Album art background', 'Blurred behind the card. Starts as the Media card in Root has it', backdropNow, (on) => set({ backdrop: on }))}
          {row('Extra buttons', 'Like, Shuffle and Repeat, when the app has them', settings.extraButtons, (on) => set({ extraButtons: on }))}
          {row('Fetch and save lyrics', 'Looks songs up on LRCLIB as they play and keeps the lyrics on this phone', settings.fetchLyrics, (on) => set({ fetchLyrics: on }))}
          {row(`Never look up lyrics for ${item.media.appLabel}`, 'Blocks any request for this app from here. Lyrics already saved still show', blocked, (on) =>
            set({ lyricsBlocked: on ? [...settings.lyricsBlocked, pkg] : settings.lyricsBlocked.filter((p) => p !== pkg) }),
          )}
        </View>
      ) : null}
    </>
  );
}

/** A live notification opened out: the whole card (title, text, buttons); its progress bar runs along the bottom edge (drawn by GlanceCard). */
export function LiveFullBody({ item, onClose }: { item: GlanceItem; onClose?: () => void }) {
  const colors = useColors();
  if (!item.live) return null;
  return (
    <>
      <LiveNotificationView item={item.live} barBelow />
      {onClose ? (
        <Pressable hitSlop={12} style={styles.collapse} onPress={onClose}>
          <ChevronUp size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </>
  );
}

/** A ride opened out: TransTrack's ride card. Its stops need room to scroll, so they open on Root. */
export function RideFullBody({ item, onClose }: { item: GlanceItem; onClose?: () => void }) {
  const colors = useColors();
  const { ride } = item;
  if (!ride) return null;
  return (
    <>
      <View style={[styles.stripe, { backgroundColor: ride.color }]} />
      <RideSign
        ride={ride}
        open={false}
        onFollow={() => {
          useMessagesStore.getState().setOpen(false);
          followOnRoot(ride.id);
        }}
      />
      {onClose ? (
        <Pressable hitSlop={12} style={styles.collapse} onPress={onClose}>
          <ChevronUp size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </>
  );
}

/** Anything but a chat: an icon, a headline, one line under it. */
function GlanceCard({ item, count, fade, fill, open, onToggle, onNatural }: { item: GlanceItem; count?: number; fade?: ComponentProps<typeof Animated.View>['style']; fill?: boolean; open?: boolean; onToggle?: () => void; onNatural?: (h: number) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const Icon = item.Icon;
  const backdrop = useMediaBackdrop(item);
  // Any card opens on a tap (to its whole text, and its button when it has one).
  const expandable = !!onToggle;
  // A live or now-playing card opened out is the same card, grown (so its height can ease), with its own contents.
  const full = !!open && !!onToggle && !!(item.live || item.media || item.ride);
  return (
    <Surface material="card" radius={18} style={[fill ? styles.fill : null, fill || item.live || item.ride || item.progress !== undefined ? styles.clip : null]}>
      {backdrop && item.media?.artUri ? <MediaBackdropFill uri={item.media.artUri} /> : null}
      {/* The padding lives here, not on the Surface, so this view's height is the card's natural height whatever size the Surface is mid-grow. */}
      <View style={[styles.card, full && (item.live || item.ride) ? styles.liveCard : null, full && item.media ? styles.mediaCard : null]} onLayout={(e) => onNatural?.(e.nativeEvent.layout.height)}>
      {full && item.live ? <LiveFullBody item={item} onClose={onToggle} /> : null}
      {full && item.ride ? <RideFullBody item={item} onClose={onToggle} /> : null}
      {full && item.media ? <MediaFullBody item={item} onClose={onToggle} /> : null}
      {full ? null : <Pressable style={styles.row} onPress={expandable ? onToggle : undefined} onLongPress={item.media ? goToMediaCard : showListing}>
          {item.chat ? (
            <ChatAvatar chat={item.chat} />
          ) : item.ride ? (
            <RideBullet bullet={item.ride.bullet} size={28} />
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
      </Pressable>}
      {open && !full && item.onPress ? (
        <Pressable
          style={[styles.openBtn, { backgroundColor: colors.accent }]}
          onPress={() => {
            haptics.step();
            item.onPress?.();
          }}
        >
          <Text style={[styles.openLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]}>{item.pressLabel ?? (item.source === 'codes' ? 'Copy code' : 'Open')}</Text>
        </Pressable>
      ) : null}
      {open && !full && item.done ? (
        <Pressable style={[styles.openBtn, { backgroundColor: colors.borderStrong }]} onPress={item.done.run}>
          <Text style={[styles.openLabel, { color: colors.text, fontFamily: fonts.semibold }]}>{item.done.label}</Text>
        </Pressable>
      ) : null}
      </View>
      {item.live ? (
        <View style={styles.bottomBar} pointerEvents="none">
          <LiveProgressBar item={item.live} />
        </View>
      ) : item.progress !== undefined ? (
        <View style={styles.bottomBar} pointerEvents="none">
          <ThinBar fraction={item.progress} />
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
      <Text style={[styles.initialText, { color: colors.backgroundSolid, fontFamily: fonts.heavy }]}>{(Array.from(name)[0] ?? '').toUpperCase()}</Text>
    </View>
  );
}

/** A chat: one line and the latest message. Tapped, it opens out to the whole message and the reply box (an Open button instead, when it can't be replied to here). */
function StripCard({ chat, count, fade, fill, open, onToggle }: { chat: NativeMessageNotification; count: number; fade?: ComponentProps<typeof Animated.View>['style']; fill?: boolean; open?: boolean; onToggle?: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const appIcon = useInstalledAppsStore((s) => s.apps.find((app) => app.packageName === chat.packageName)?.iconUri ?? null);
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  // Replying: the reply box lifts out of the card and floats over a darkened screen (ReplyBox) until the keyboard goes away.
  const replyRef = useRef<View>(null);
  const [origin, setOrigin] = useState<ReplyOrigin | null>(null);
  const startReply = () => {
    haptics.step();
    replyRef.current?.measureInWindow((x, y, width, height) => {
      setOrigin({ x, y, width, height });
      setSent(false);
      setReplying(true);
    });
  };
  // Closing the card puts the reply box away too.
  useEffect(() => {
    if (!open) setReplying(false);
  }, [open]);
  const name = chat.title ?? chat.appLabel;
  const last = chat.messages[chat.messages.length - 1];

  const type = (now: string) => {
    setText(now);
    setSent(false);
  };
  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    haptics.step();
    if (await replyToNotification(chat.key, body)) setSent(true);
    else {
      // Not sent: put the words back, unless something new has been typed.
      setText((now) => now || body);
      haptics.error();
    }
  };

  return (
    <Surface material="card" radius={18} style={[styles.card, fill ? styles.fill : null]}>
      <View>
      <View style={styles.row}>
        <Pressable
          style={styles.main}
          onLongPress={showListing}
          onPress={() => {
            if (onToggle) onToggle();
            else haptics.step();
          }}
        >
          <ChatAvatar chat={chat} />
          <Animated.View style={[styles.text, fade]}>
            <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={open ? 2 : 1}>
              {name}
              {count > 1 ? <Text style={{ color: colors.textFaint, fontFamily: fonts.medium }}>{`  +${count - 1}`}</Text> : null}
            </Text>
            <View style={styles.line}>
              {last?.mime ? attachmentIcon(last.mime, colors.textMuted) : null}
              {last?.text ? (
                <Text style={[styles.msg, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={open ? undefined : 1}>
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
      {open && !chat.canReply ? (
        <Pressable
          style={[styles.openBtn, { backgroundColor: colors.accent }]}
          onPress={() => {
            haptics.step();
            void openNotification(chat.key);
          }}
        >
          <Text style={[styles.openLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Open</Text>
        </Pressable>
      ) : null}
      {open && chat.canReply ? (
        <Pressable ref={replyRef} collapsable={false} onPress={startReply} style={replying ? styles.hidden : null}>
          <Surface material="inset" radius={16} style={styles.reply}>
            <Text style={[styles.input, { color: colors.textFaint, fontFamily: fonts.regular }]}>Reply</Text>
            <Send size={19} color={colors.textFaint} />
          </Surface>
        </Pressable>
      ) : null}
      </View>
      <ReplyBox visible={replying} origin={origin} text={text} sent={sent} onChangeText={type} onSend={() => void send()} onClose={() => setReplying(false)} />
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
  // Opened, the front card reaches 94% of the screen width (the strip is 80%: 7% more each side of it, as a share of the strip = 8.75%, see growStyle).
  veilClip: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 18, overflow: 'hidden' },
  fill: { flex: 1 },
  clip: { overflow: 'hidden' },
  mediaCard: { paddingHorizontal: 14, paddingTop: 26, paddingBottom: 14 },
  grab: { position: 'absolute', top: 6, alignSelf: 'center' },
  cog: { position: 'absolute', top: 8, right: 8, zIndex: 2 },
  cogPanel: { gap: 10, paddingTop: 4 },
  cogRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cogText: { flex: 1 },
  cogLabel: { fontSize: 14 },
  cogHint: { fontSize: 11.5 },
  collapse: { position: 'absolute', top: 10, right: 10 },
  openBtn: { marginTop: 8, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  openLabel: { fontSize: 13 },
  liveCard: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 16, overflow: 'hidden' },
  stripe: { position: 'absolute', left: 0, right: 0, top: 0, height: STRIPE },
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
  hidden: { opacity: 0 },
});
