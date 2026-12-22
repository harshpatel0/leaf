import { BellOff, Clock, Send, Trash2 } from 'lucide-react-native';
import { memo, type ComponentProps, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Image, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { THEME_SHOWS_WALLPAPER } from '@/consts/colors';
import { useBackgroundUri } from '@/data/backgroundStore';
import { attachmentLabel, clearChat, messagesVeil, queueMessage, useMessagesStore } from '@/data/messagesStore';
import { useUiStore } from '@/data/uiStore';
import { GLANCE_SOURCES, type GlanceItem } from '@/glance/sources';
import { dismissGlance, glanceSig, useDismissed } from '@/glance/dismissed';
import { useGlanceItems } from '@/glance/useGlanceItems';
import { useColors, useIsLightTheme } from '@/hooks/useColors';
import { useFontFamily, useHeadingStyle } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { useLook } from '@/interface/current';
import { useOnResume } from '@/hooks/usePageResume';
import { LiveFullBody, MediaBackdropFill, MediaFullBody, useMediaBackdrop } from '@/components/pinned/GlanceStrip';
import { LiveProgressBar } from '@/root/live/LiveNotificationView';
import { BoxedFigures } from '@/root/widgets/commute/BoxedTime';
import { chatPicture, invokeNotificationAction, openNotification, replyToNotification, type NativeMessageNotification } from '@/native/notifications';
import { BlurActiveContext, Cutout, PressableSurface, Surface, SurfaceFill } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';
import { createStyles } from '@/ui/styles';

/** Same spring as a card expanding (CardFrame's BODY_SPRING). */
const SPRING = { duration: 540, dampingRatio: 0.9 };
const COMMIT_PX = 110;

/** Shown when there's nothing to read; one is picked each time the pane opens. */
const NO_MESSAGES = [
  'Nobody’s talking to you. Enjoy it.',
  'Inbox zero, but make it social.',
  'Not a peep.',
  'All quiet on the group chat front.',
  'Your phone is being suspiciously peaceful.',
  'Nobody needs you right now. Rare. Treasure it.',
  'Zero messages. The group chat must be asleep.',
  'No one’s replying because no one’s asking. Bliss.',
  'Even the spam is taking a break.',
  'Nobody is typing...',
  'Is your phone working?',
  'You’ve replied to everyone. Terrifyingly efficient.',
  'Nothing to answer, nobody to ignore.',
  'No messages. Plausible deniability is intact.',
  'Nothing new. Check back when someone remembers you exist.',
  'No messages. Maybe stop using Excel as a messaging app and try an actual one.',
  '“You’ve got mail,” said no one. Not today.',
];

/** Only when Settings allows: these poke at you a little. */
const CHEEKY_NO_MESSAGES = [
  'No messages. Either you’re very chill or very unpopular. We won’t say which.',
  'Your friends are busy living, apparently.',
];

/** The veil's lit edge and the soft feather under it (as Leaf Assistant's pull-down). */
const GLOW_HEIGHT = 56;
const FEATHER_HEIGHT = 90;

/**
 * Swipe down on Tiles: a frosted veil with a lit lower edge slides down (the same veil as Leaf Assistant's pull-down) and your
 * message notifications ride on it as cards, newest at the bottom. Read live from the notification shade - nothing is saved.
 * Swipe a card right to clear it, left to queue it on the "Reply later" card on Root; reply or use the app's own buttons here.
 * Swipe up (or back) to send the veil back up.
 */
export function MessagesPane() {
  const open = useMessagesStore((s) => s.open);
  const [mounted, setMounted] = useState(open);
  const { height } = useWindowDimensions();
  const pulling = useMessagesStore((s) => s.pulling);
  const { progress, drag } = messagesVeil;

  useEffect(() => {
    // A finger is pulling it down from Tiles: it is on screen and follows the finger (Tiles drives the progress).
    // (If it is already open the open animation wins: a stale `pulling` must not strand it half-drawn.)
    if (pulling && !open) {
      setMounted(true);
      return;
    }
    if (open) {
      setMounted(true);
      drag.value = 0;
      progress.value = withSpring(1, SPRING);
    } else {
      progress.value = withTiming(0, { duration: 260, easing: Easing.bezier(0.4, 0, 0.2, 1) }, (done) => {
        if (done) runOnJS(setMounted)(false);
      });
    }
  }, [open, pulling, progress, drag]);

  // Back from another app (or the shade): the open / close animation may have been cut off, and its finish callback (which
  // unmounts the pane) never runs. Snap the shared values to what the store says, so the pane is either fully there or fully gone.
  useOnResume(() => {
    const isOpen = useMessagesStore.getState().open;
    cancelAnimation(progress);
    cancelAnimation(drag);
    drag.value = 0;
    progress.value = isOpen ? 1 : 0;
    if (isOpen) {
      setMounted(true);
    } else {
      messagesVeil.lift.value = 0;
      setMounted(false);
    }
  });

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      useMessagesStore.getState().setOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [open]);

  const close = () => {
    haptics.grow();
    useMessagesStore.getState().setOpen(false);
  };
  const pullUp = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(-18)
        .failOffsetX([-30, 30])
        .onUpdate((e) => {
          drag.value = Math.min(0, e.translationY);
        })
        .onEnd((e) => {
          if (e.translationY < -80 || e.velocityY < -700) {
            // Carry on from where the finger left it.
            progress.value = 1 + drag.value / height;
            drag.value = 0;
            runOnJS(close)();
          } else {
            drag.value = withSpring(0, SPRING);
          }
        })
        .onFinalize(() => {
          if (drag.value !== 0) drag.value = withSpring(0, SPRING);
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [height],
  );

  // The same swipe up, from a strip along the bottom edge: it does not share the touch with the list's own scrolling,
  // so it always works however full the list is. A short pull is enough.
  const pullUpEdge = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(-6)
        .failOffsetX([-40, 40])
        .onUpdate((e) => {
          drag.value = Math.min(0, e.translationY);
        })
        .onEnd((e) => {
          if (e.translationY < -60 || e.velocityY < -500) {
            progress.value = 1 + drag.value / height;
            drag.value = 0;
            runOnJS(close)();
          } else {
            drag.value = withSpring(0, SPRING);
          }
        })
        .onFinalize(() => {
          if (drag.value !== 0) drag.value = withSpring(0, SPRING);
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [height],
  );
  const insets = useSafeAreaInsets();
  const colors = useColors();

  const veilStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, progress.value * 2),
    transform: [{ translateY: (progress.value - 1) * height + drag.value }],
  }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value + drag.value / height }));

  if (!mounted) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={open ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, scrimStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => useMessagesStore.getState().setOpen(false)} />
      </Animated.View>
      <GestureDetector gesture={pullUp}>
        <Animated.View style={[StyleSheet.absoluteFill, veilStyle]} renderToHardwareTextureAndroid={false}>
          <Veil />
          <PaneBody />
        </Animated.View>
      </GestureDetector>
      {/* Swipe up from the bottom edge to send the veil back up. */}
      <GestureDetector gesture={pullUpEdge}>
        {/* Rides with the veil (it is its bottom edge), so the handle slides in and out with it. */}
        <Animated.View style={[styles.edgeZone, { height: 44 + insets.bottom }, veilStyle]}>
          <View style={[styles.grabPill, { bottom: insets.bottom + 12, backgroundColor: colors.textFaint }]} />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/** The frost, its lit lower edge and the feather under it. */
function Veil() {
  const colors = useColors();
  // White on the dark themes, black on the light ones.
  const edge = useIsLightTheme() ? '#000000' : '#FFFFFF';
  const { glow } = useLook().features;
  const showsWallpaper = useUiStore((state) => THEME_SHOWS_WALLPAPER[state.theme]);
  const hasPicture = useBackgroundUri() !== null && showsWallpaper;
  const { height } = useWindowDimensions();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <BlurActiveContext.Provider value>
        {/* No frost to hide what's behind: your wallpaper itself, or in the plain themes a plain page. */}
        {glow || !hasPicture ? null : <Cutout />}
        <SurfaceFill material={glow || hasPicture ? 'card' : 'sheet'} />
      </BlurActiveContext.Provider>
      {glow ? null : <View style={[styles.edge, { bottom: 0, height: 3, backgroundColor: colors.accent }]} />}
      {glow ? (
      <>
      <View style={[styles.edge, { bottom: 0, height: GLOW_HEIGHT }]}>
        <Svg width="100%" height={GLOW_HEIGHT}>
          <Defs>
            <LinearGradient id="msgGlow" x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor={edge} stopOpacity={0.4} />
              <Stop offset="0.35" stopColor={edge} stopOpacity={0.14} />
              <Stop offset="1" stopColor={edge} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height={GLOW_HEIGHT} fill="url(#msgGlow)" />
        </Svg>
      </View>
      <View style={[styles.edge, { top: height, height: FEATHER_HEIGHT }]}>
        <Svg width="100%" height={FEATHER_HEIGHT}>
          <Defs>
            <LinearGradient id="msgFeather" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.backgroundSolid} stopOpacity={0.5} />
              <Stop offset="1" stopColor={colors.backgroundSolid} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height={FEATHER_HEIGHT} fill="url(#msgFeather)" />
        </Svg>
      </View>
      </>
      ) : null}
    </View>
  );
}

function PaneBody() {
  const chats = useMessagesStore((s) => s.chats);
  const access = useMessagesStore((s) => s.access);
  const colors = useColors();
  const fonts = useFontFamily();
  const heading = useHeadingStyle();
  const insets = useSafeAreaInsets();
  const scroll = useRef<KeyboardAwareScrollViewRef>(null);
  const cheeky = useUiStore((state) => state.cheekyEmpty);
  const [roll] = useState(() => Math.random());
  // Chats as full cards, the rest of At a Glance as small ones, all by time with the newest at the bottom.
  const dismissed = useDismissed((s) => s.sigs);
  const glance = useGlanceItems(true).filter((g) => !dismissed.includes(glanceSig(g)));
  const now = useNow();
  const entries = useMemo(() => {
    const at = (t?: number) => t ?? now;
    const rows = [
      ...chats.map((chat) => ({ chat, time: chat.messages[chat.messages.length - 1]?.time ?? 0 })),
      ...glance.filter((g) => !g.chat).map((item) => ({ item, time: at(item.time) })),
    ];
    return rows.sort((a, b) => a.time - b.time);
  }, [chats, glance, now]);
  const pool = cheeky ? [...NO_MESSAGES, ...CHEEKY_NO_MESSAGES] : NO_MESSAGES;
  const quip = pool[Math.floor(roll * pool.length)];
  return (
    <View style={[styles.pane, { paddingTop: insets.top + 8 }]}>
      <Text style={[styles.heading, { color: colors.onPage, fontFamily: fonts.heavy }, heading]} numberOfLines={1}>
        At a Glance
      </Text>
      {/* Keyboard-aware: opening a reply scrolls its card up above the keyboard. */}
      <KeyboardAwareScrollView
        ScrollViewComponent={ScrollView as unknown as ComponentProps<typeof KeyboardAwareScrollView>['ScrollViewComponent']}
        bottomOffset={24}
        ref={scroll}
        // Newest at the bottom, and the view rests there.
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 90 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {entries.length === 0 ? (
          <Text style={[styles.empty, { color: colors.onPageMuted, fontFamily: fonts.medium }]}>
            {access ? quip : 'Turn on notification access in Settings to see your messages here.'}
          </Text>
        ) : null}
        {entries.map((e) => ('chat' in e ? <ChatCard key={e.chat.key} chat={e.chat} /> : <SmallCard key={e.item.id} item={e.item} />))}
      </KeyboardAwareScrollView>
    </View>
  );
}

/** An At a Glance item that is not a chat: a slim card, newest at the bottom like the chats. */
function SmallCard({ item }: { item: GlanceItem }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const Icon = item.Icon;
  const backdrop = useMediaBackdrop(item);
  const finish = (dir: 'clear' | 'off') => {
    haptics.step();
    dismissGlance(item);
    if (dir === 'off' && item.live) {
      // Live things have their own switch: left-swipe keeps just this app off the live cards.
      useUiStore.getState().hideFromLive(item.live.packageName);
      toast(`${item.live.appLabel} hidden from Live. Bring it back in Settings → Hidden from Live`);
    } else if (dir === 'off') {
      useUiStore.getState().toggleGlance(item.source);
      toast(`${GLANCE_SOURCES.find((g) => g.id === item.source)?.label ?? 'This'} turned off. Turn it back on in Settings → At a Glance`);
    }
  };
  // Swipe right to clear this one; left to switch the whole source off (they cannot be queued as reminders).
  const pan = Gesture.Pan()
    .activeOffsetX([-14, 14])
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      x.value = e.translationX;
    })
    .onEnd((e) => {
      if (Math.abs(e.translationX) > COMMIT_PX) {
        const dir = e.translationX > 0 ? 'clear' : 'off';
        x.value = withTiming(Math.sign(e.translationX) * width, { duration: 180 }, (done) => {
          if (done) runOnJS(finish)(dir);
        });
      } else {
        x.value = withSpring(0, SPRING);
      }
    });
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const hint = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, x.value / COMMIT_PX)) }));
  const offHint = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, -x.value / COMMIT_PX)) }));
  return (
    <View style={styles.smallWrap}>
      <Animated.View style={[styles.hint, styles.hintLeft, hint]} pointerEvents="none">
        <Trash2 size={22} color={colors.onPage} />
      </Animated.View>
      <Animated.View style={[styles.hint, styles.hintRight, offHint]} pointerEvents="none">
        <BellOff size={22} color={colors.onPage} />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={cardStyle}>
          <Surface material="card" radius={18} style={[styles.small, item.live ? styles.smallLive : null, item.media ? styles.smallMedia : null]}>
            {backdrop && item.media?.artUri ? <MediaBackdropFill uri={item.media.artUri} /> : null}
            {/* On this screen cards are opened out already: a live one in full, what is playing as its player, the rest with all their text. */}
            {item.live ? (
              <>
                <LiveFullBody item={item} />
                <View style={styles.smallBar} pointerEvents="none">
                  <LiveProgressBar item={item.live} />
                </View>
              </>
            ) : item.media ? (
              <MediaFullBody item={item} />
            ) : (
            <>
            <Pressable
              style={styles.smallRow}
              disabled={!item.onPress}
              onPress={() => {
                item.onPress?.();
                if (item.onPress && item.source !== 'codes') useMessagesStore.getState().setOpen(false);
              }}
            >
              {item.iconUri ? (
                <Image source={{ uri: item.iconUri }} style={styles.smallIcon} />
              ) : (
                <View style={[styles.smallIcon, styles.initial, { backgroundColor: colors.accent }]}>
                  <Icon size={15} color={colors.backgroundSolid} />
                </View>
              )}
              <View style={styles.who}>
                {item.code ? (
                  <View style={styles.smallRow}>
                    <BoxedFigures text={item.code} ink={colors.accent} size="small" />
                  </View>
                ) : (
                  <Text style={[styles.smallTitle, { color: colors.text, fontFamily: fonts.bold }]}>{item.title}</Text>
                )}
                {item.text ? <Text style={[styles.smallText, { color: colors.textMuted, fontFamily: fonts.regular }]}>{item.text}</Text> : null}
              </View>
            </Pressable>
            {item.onPress ? (
              <Pressable
                style={[styles.smallBtn, { backgroundColor: colors.accent }]}
                onPress={() => {
                  haptics.step();
                  item.onPress?.();
                  if (item.source !== 'codes') useMessagesStore.getState().setOpen(false);
                }}
              >
                <Text style={[styles.smallBtnLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]}>{item.source === 'codes' ? 'Copy code' : 'Open'}</Text>
              </Pressable>
            ) : null}
            </>
            )}
          </Surface>
        </Animated.View>
      </GestureDetector>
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
                <Image source={chatPicture(chat.iconUri)} style={styles.avatar} />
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
                {/* WhatsApp lists "Mark as read" twice: show each title once. */}
                {chat.actions.filter((a, i, all) => all.findIndex((o) => o.title === a.title) === i).map((a) => (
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

const styles = createStyles({
  pane: { flex: 1 },
  heading: { fontSize: 34, paddingHorizontal: 20, paddingBottom: 4 },
  edge: { position: 'absolute', left: 0, right: 0 },
  edgeZone: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  grabPill: { position: 'absolute', alignSelf: 'center', width: 36, height: 4, borderRadius: 2, opacity: 0.6 },
  list: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 14, gap: 12 },
  empty: { textAlign: 'center', fontSize: 15, paddingVertical: 24 },
  hint: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 22 },
  hintLeft: { left: 0 },
  hintRight: { right: 0 },
  card: { padding: 14, gap: 10 },
  // Same width as the message cards: the list's own padding sets it.
  smallWrap: { alignSelf: 'stretch' },
  small: { paddingHorizontal: 12, paddingVertical: 8 },
  smallLive: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 16, overflow: 'hidden' },
  smallMedia: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14 },
  smallBar: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  smallBtn: { marginTop: 8, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  smallBtnLabel: { fontSize: 13 },
  smallRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  smallIcon: { width: 28, height: 28, borderRadius: 14 },
  smallTitle: { fontSize: 14 },
  smallText: { fontSize: 12 },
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
