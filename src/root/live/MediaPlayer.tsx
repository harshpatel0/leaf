import { Image } from 'expo-image';
import { ArrowDown, ArrowRight, Cast, Heart, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Sparkles } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { usePagerGesture } from '@/context/PagerGestureContext';
import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNowSeconds } from '@/hooks/useNow';
import { invokeNotificationAction, mediaCommand, mediaCustomAction, type NativeMediaSession } from '@/native/notifications';
import { refreshMediaSoon, useMediaExtras, type MediaAction } from '@/data/liveStore';
import { useCardGesture } from '@/root/CardGestureContext';
import { MediaSources, SourceIcon } from '@/root/live/MediaSources';
import { OneLyric, SongExtras } from '@/root/live/SongExtras';
import { Marquee } from '@/ui/Marquee';
import { cleanArtist } from '@/utils/mediaArtist';
import { haptics } from '@/utils/haptics';
import { pad } from '@/utils/formatTime';

/** What the app already says about where it's playing - "Listening on LIVING-ROOM-PC", "Casting to Kitchen" - is used as it is. */
const SAYS_WHERE = /^(?:listening|playing|casting|cast|streaming|connected|now playing|on|to)\b/i;

/** The line under the seek bar: the app's own wording when it has some, else "Listening on <name>" / "another device". */
function deviceLine(where: string | null): string {
  const text = where?.trim();
  if (!text) return 'Listening on another device';
  return SAYS_WHERE.test(text) ? text : `Listening on ${text}`;
}

/** Where playback is now - extrapolated from the last report while playing, ticking each second. */
export function usePlaybackPosition(session: NativeMediaSession): number {
  const playing = session.state === 'playing';
  const now = useNowSeconds(playing);

  const elapsed = playing ? Math.max(0, now - session.capturedAt) * session.speed : 0;
  const position = session.positionMs + elapsed;
  return session.durationMs ? Math.min(session.durationMs, position) : position;
}

function formatMs(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/**
 * Ratio's media card body: the track title with →/↓ (tap to collapse / expand,
 * like every card) on the same line as prev / play-pause / next, play-pause in
 * the accent; the artist beneath. Expanded adds artwork and "On Spotify" (tap
 * to open the app). A seek bar you can drag sits at the bottom.
 */
export function MediaPlayer({
  session,
  expanded,
  fullscreen = false,
  narrow = false,
  glance = false,
  glanceButtons = false,
  autoLyrics = false,
  onAllowApp,
  onToggleExpanded,
}: {
  session: NativeMediaSession;
  expanded: boolean;
  /** Filling the screen: all the lyrics and the whole overview. */
  fullscreen?: boolean;
  /** Half a row wide: the cover on top, then title, artist, one row of controls and the seek bar. Lyrics wait for full width. */
  narrow?: boolean;
  /** At a Glance: title, artist, the line being sung, previous / play / next and the seek bar. No Like or other buttons, no summary. */
  glance?: boolean;
  /** With `glance`: also the app's Like / Shuffle / Repeat buttons. */
  glanceButtons?: boolean;
  /** Lyrics and the Genius summary are looked up without asking (this card's setting, or this app is on its list). */
  autoLyrics?: boolean;
  /** "Always fetch when this app plays": adds it to the card's list. */
  onAllowApp: () => void;
  onToggleExpanded: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const playing = session.state === 'playing' || session.state === 'buffering';
  const send = (command: 'toggle' | 'next' | 'previous' | 'open') => {
    haptics.step();
    void mediaCommand(session.key, command);
  };
  const Arrow = expanded ? ArrowDown : ArrowRight;
  const { artist, recommended } = cleanArtist(session.artist);
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  // The app's own Like button and where it's playing, borrowed from its notification.
  const extras = useMediaExtras(session);
  const press = (action: MediaAction) => {
    if (!extras) return;
    haptics.step();
    // The app flips the button itself (Like → Unlike, Shuffle on/off); it's read again soon after to show it.
    if (action.source === 'session' && action.action) void mediaCustomAction(session.key, action.action).then(refreshMediaSoon);
    else if (extras.key) void invokeNotificationAction(extras.key, action.index).then(refreshMediaSoon);
  };

  if (glance) {
    return (
      <View style={styles.gap}>
        <MediaSources current={session} />
        <View>
          <View style={styles.top}>
            <View style={styles.titleRow}>
              <Marquee text={session.title} active style={[styles.title, styles.titleNarrow, { color: colors.text, fontFamily: fonts.heavy }]} />
            </View>
            <View style={styles.controls}>
              <Pressable onPress={() => send('previous')} disabled={!session.canPrevious} hitSlop={10}>
                <SkipBack size={22} color={session.canPrevious ? colors.text : colors.textFaint} strokeWidth={2.2} />
              </Pressable>
              <Pressable onPress={() => send('toggle')} hitSlop={10}>
                {playing ? (
                  <Pause size={30} color={colors.accent} fill={colors.accent} strokeWidth={0} />
                ) : (
                  <Play size={30} color={colors.accent} fill={colors.accent} strokeWidth={0} />
                )}
              </Pressable>
              <Pressable onPress={() => send('next')} disabled={!session.canNext} hitSlop={10}>
                <SkipForward size={22} color={session.canNext ? colors.text : colors.textFaint} strokeWidth={2.2} />
              </Pressable>
            </View>
          </View>
          <View style={styles.artistRow}>
            {artist ? (
              <Text style={[styles.artist, styles.artistText, { color: colors.textFaint, fontFamily: fonts.semibold }]} numberOfLines={1}>
                {artist}
              </Text>
            ) : (
              <View style={styles.artistText} />
            )}
            {/* The app playing it: tap to go to it, unless it's on a computer. */}
            <Pressable onPress={() => send('open')} disabled={session.computer} hitSlop={10} style={styles.appIcon} accessibilityLabel={session.computer ? `${session.appLabel} on ${session.device}` : `Open ${session.appLabel}`}>
              <SourceIcon session={session} size={22} />
            </Pressable>
          </View>
        </View>
        <OneLyric session={session} auto={autoLyrics} />
        {session.durationMs ? <SeekBar session={session} /> : null}
        {glanceButtons && extras && extras.actions.length > 0 ? (
          <View style={styles.actionsRow}>
            {extras.actions.slice(0, 4).map((action) => {
              const active = action.on === true;
              const tint = active ? colors.accent : colors.textMuted;
              return (
                <Pressable key={`${action.source}-${action.index}-${action.title}`} onPress={() => press(action)} hitSlop={10} accessibilityLabel={action.title} style={styles.action}>
                  {action.kind === 'like' ? (
                    <Heart size={20} color={tint} fill={active ? colors.accent : 'none'} strokeWidth={2.2} />
                  ) : action.kind === 'shuffle' ? (
                    <Shuffle size={19} color={tint} strokeWidth={2.2} />
                  ) : action.kind === 'repeat' ? (
                    action.one ? <Repeat1 size={19} color={tint} strokeWidth={2.2} /> : <Repeat size={19} color={tint} strokeWidth={2.2} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  }

  if (narrow) {
    return (
      <View style={styles.gap}>
        {expanded ? <MediaSources current={session} /> : null}
        {expanded && session.artUri ? <Image source={{ uri: session.artUri }} style={styles.artNarrow} contentFit="cover" transition={150} /> : null}
        <View>
          <Pressable onPress={onToggleExpanded} style={styles.titleRow} hitSlop={6}>
            <Marquee text={session.title} active={onRoot} style={[styles.title, styles.titleNarrow, { color: colors.text, fontFamily: fonts.heavy }]} />
            <Arrow size={18} color={colors.text} strokeWidth={2.6} />
          </Pressable>
          {artist || recommended ? (
            <View style={styles.artistRow}>
              {artist ? (
                <Text style={[styles.artist, styles.artistText, { color: colors.textFaint, fontFamily: fonts.semibold }]} numberOfLines={1}>
                  {artist}
                </Text>
              ) : null}
              {recommended ? <Sparkles size={14} color={colors.accent} style={styles.sparkle} /> : null}
            </View>
          ) : null}
        </View>
        <View style={styles.controlsNarrow}>
          <Pressable onPress={() => send('previous')} disabled={!session.canPrevious} hitSlop={10}>
            <SkipBack size={22} color={session.canPrevious ? colors.text : colors.textFaint} strokeWidth={2.2} />
          </Pressable>
          <Pressable onPress={() => send('toggle')} hitSlop={10}>
            {playing ? (
              <Pause size={32} color={colors.accent} fill={colors.accent} strokeWidth={0} />
            ) : (
              <Play size={32} color={colors.accent} fill={colors.accent} strokeWidth={0} />
            )}
          </Pressable>
          <Pressable onPress={() => send('next')} disabled={!session.canNext} hitSlop={10}>
            <SkipForward size={22} color={session.canNext ? colors.text : colors.textFaint} strokeWidth={2.2} />
          </Pressable>
        </View>
        {session.durationMs ? <SeekBar session={session} /> : null}
        {expanded && extras && extras.actions.length > 0 ? (
          <View style={styles.actionsRow}>
            {extras.actions.slice(0, 4).map((action) => {
              const active = action.on === true;
              const tint = active ? colors.accent : colors.textMuted;
              return (
                <Pressable key={`${action.source}-${action.index}-${action.title}`} onPress={() => press(action)} hitSlop={10} accessibilityLabel={action.title} style={styles.action}>
                  {action.kind === 'like' ? (
                    <Heart size={20} color={tint} fill={active ? colors.accent : 'none'} strokeWidth={2.2} />
                  ) : action.kind === 'shuffle' ? (
                    <Shuffle size={19} color={tint} strokeWidth={2.2} />
                  ) : action.kind === 'repeat' ? (
                    action.one ? <Repeat1 size={19} color={tint} strokeWidth={2.2} /> : <Repeat size={19} color={tint} strokeWidth={2.2} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      {expanded ? <MediaSources current={session} /> : null}
      <View>
        {/* Title and controls share one row, so they line up. */}
        <View style={styles.top}>
          <Pressable onPress={onToggleExpanded} style={styles.titleRow} hitSlop={6}>
            {/* A long title scrolls once each time you swipe to Root, then rests. */}
            <Marquee text={session.title} active={onRoot} style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }]} />
            <Arrow size={22} color={colors.text} strokeWidth={2.6} />
          </Pressable>

          <View style={styles.controls}>
            <Pressable onPress={() => send('previous')} disabled={!session.canPrevious} hitSlop={10}>
              <SkipBack size={24} color={session.canPrevious ? colors.text : colors.textFaint} strokeWidth={2.2} />
            </Pressable>
            <Pressable onPress={() => send('toggle')} hitSlop={10}>
              {playing ? (
                <Pause size={30} color={colors.accent} fill={colors.accent} strokeWidth={0} />
              ) : (
                <Play size={30} color={colors.accent} fill={colors.accent} strokeWidth={0} />
              )}
            </Pressable>
            <Pressable onPress={() => send('next')} disabled={!session.canNext} hitSlop={10}>
              <SkipForward size={24} color={session.canNext ? colors.text : colors.textFaint} strokeWidth={2.2} />
            </Pressable>
          </View>
        </View>
        {/* A recommendation label from the app isn't an artist - a sparkle says it instead. */}
        {artist || recommended ? (
          <View style={styles.artistRow}>
            {artist ? (
              <Text style={[styles.artist, styles.artistText, { color: colors.textFaint, fontFamily: fonts.semibold }]} numberOfLines={1}>
                {artist}
              </Text>
            ) : null}
            {recommended ? <Sparkles size={15} color={colors.accent} style={styles.sparkle} /> : null}
          </View>
        ) : null}
      </View>

      {expanded ? (
        <Pressable onPress={() => send('open')} disabled={session.computer} style={styles.meta}>
          {session.artUri ? (
            <Image source={{ uri: session.artUri }} style={styles.art} contentFit="cover" transition={150} />
          ) : null}
          <View style={styles.metaText}>
            {session.album ? (
              <Text style={[styles.album, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
                {session.album}
              </Text>
            ) : null}
            <Text style={[styles.onApp, { color: colors.text, fontFamily: fonts.semibold }]}>On {session.appLabel}</Text>
            {session.device ? (
              <Text style={[styles.album, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
                {session.device}
              </Text>
            ) : null}
          </View>
        </Pressable>
      ) : null}
      {expanded ? <SongExtras session={session} fullscreen={fullscreen} auto={autoLyrics} onAllowApp={onAllowApp} /> : null}
      {session.durationMs ? <SeekBar session={session} /> : null}
      {/* Playing on another device (Spotify Connect, a cast): said under the seek bar. */}
      {extras?.remote ? (
        <View style={styles.device}>
          <Cast size={13} color={colors.accent} strokeWidth={2.4} />
          <Text style={[styles.deviceText, { color: colors.accentText, fontFamily: fonts.semibold }]} numberOfLines={1}>
            {deviceLine(extras.where)}
          </Text>
        </View>
      ) : null}
      {/* The music app's own buttons - Like, Shuffle, Repeat and what else it offers - at the bottom, out of the way of the controls. */}
      {extras && extras.actions.length > 0 ? (
        <View style={styles.actionsRow}>
          {extras.actions.map((action) => {
            const active = action.on === true;
            const tint = active ? colors.accent : colors.textMuted;
            return (
              <Pressable key={`${action.source}-${action.index}-${action.title}`} onPress={() => press(action)} hitSlop={10} accessibilityLabel={action.title} style={styles.action}>
                {action.kind === 'like' ? (
                  <Heart size={22} color={active ? colors.accent : colors.textMuted} fill={active ? colors.accent : 'none'} strokeWidth={2.2} />
                ) : action.kind === 'shuffle' ? (
                  <Shuffle size={21} color={tint} strokeWidth={2.2} />
                ) : action.kind === 'repeat' ? (
                  action.one ? <Repeat1 size={21} color={tint} strokeWidth={2.2} /> : <Repeat size={21} color={tint} strokeWidth={2.2} />
                ) : (
                  <Text style={[styles.actionLabel, { color: colors.textMuted, borderColor: colors.border, fontFamily: fonts.medium }]} numberOfLines={1}>
                    {action.title}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** The wall clock, read inside a gesture callback (which the compiler can't tell from render code, so it won't take Date.now() there). */
const wallClock = () => Date.now();

/** In LeafDesk, which redraws much of its window for every step of an animation, the glass over it included. */
const ON_COMPUTER = Platform.OS === 'web';

/**
 * Thin progress line with the position in the accent; drag or tap to seek (when the app allows it). The line moves smoothly: it
 * is one linear animation on the UI thread from where the song is now to its end, started again whenever the app reports
 * something new (a seek, a new song, play or pause) - not a bar redrawn once a second. The times above it still tick each second.
 * In LeafDesk it is redrawn once a second, with the times: there, moving it smoothly kept the processor busy for the whole song.
 */
function SeekBar({ session }: { session: NativeMediaSession }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const pagerGesture = usePagerGesture();
  const cardGesture = useCardGesture();
  const position = usePlaybackPosition(session);
  const [width, setWidth] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const duration = session.durationMs ?? 1;
  const shown = scrub ?? position;

  const progress = useSharedValue(0);
  const trackWidth = useSharedValue(0);
  const scrubbing = useRef(false);
  // Where a seek of ours landed, until the app reports its own position (it can take a moment): the bar holds there meanwhile.
  const seekedTo = useRef<{ ms: number; at: number; stamp: number } | null>(null);
  const [resync, setResync] = useState(0);
  const playing = session.state === 'playing';
  const ticked = ON_COMPUTER ? position : null;

  useEffect(() => {
    if (scrubbing.current) return;
    const local = seekedTo.current && seekedTo.current.stamp === session.capturedAt ? seekedTo.current : null;
    const base = local ? local.ms : session.positionMs;
    const at = local ? local.at : session.capturedAt;
    const ms = Math.min(duration, Math.max(0, base + (playing ? Math.max(0, Date.now() - at) * session.speed : 0)));
    // Jump to where it is (this also cancels an animation still running), then run on to the end at the song's own speed.
    progress.value = ms / duration;
    if (!ON_COMPUTER && playing && session.speed > 0 && ms < duration) {
      progress.value = withTiming(1, { duration: (duration - ms) / session.speed, easing: Easing.linear });
    }
  }, [session.key, session.positionMs, session.capturedAt, session.speed, playing, duration, resync, ticked, progress]);

  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));
  const knobStyle = useAnimatedStyle(() => ({ transform: [{ translateX: Math.max(0, progress.value * trackWidth.value - 6) }] }));

  const toMs = (x: number) => Math.min(duration, Math.max(0, (x / Math.max(1, width)) * duration));
  const holdAt = (x: number) => {
    scrubbing.current = true;
    cancelAnimation(progress);
    const ms = toMs(x);
    progress.value = ms / duration;
    setScrub(ms);
  };

  const seekTo = (x: number) => {
    const ms = toMs(x);
    seekedTo.current = { ms, at: wallClock(), stamp: session.capturedAt };
    void mediaCommand(session.key, 'seek', ms);
  };

  let pan = Gesture.Pan()
    .runOnJS(true)
    .enabled(session.canSeek)
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .onBegin((e) => holdAt(e.x))
    .onUpdate((e) => holdAt(e.x))
    .onEnd((e) => {
      haptics.step();
      seekTo(e.x);
    })
    .onFinalize(() => {
      scrubbing.current = false;
      setScrub(null);
      // Run on from wherever it was left (a seek lands first, so the bar holds there).
      setResync((n) => n + 1);
    });
  if (pagerGesture) pan = pan.blocksExternalGesture(pagerGesture);
  if (cardGesture) pan = pan.blocksExternalGesture(cardGesture);
  // A touch that never moves isn't a pan (it fails as the finger lifts), so a tap is its own gesture.
  const tap = Gesture.Tap()
    .runOnJS(true)
    .enabled(session.canSeek)
    .maxDistance(10)
    .onEnd((e) => {
      haptics.step();
      seekTo(e.x);
      setResync((n) => n + 1);
    });

  return (
    <View style={styles.seekWrap}>
      <GestureDetector gesture={Gesture.Race(pan, tap)}>
        <View
          style={styles.seekHit}
          onLayout={(e: LayoutChangeEvent) => {
            setWidth(e.nativeEvent.layout.width);
            trackWidth.value = e.nativeEvent.layout.width;
          }}
        >
          <View style={[styles.track, { backgroundColor: colors.borderStrong }]}>
            <Animated.View style={[styles.fill, { backgroundColor: colors.accent }, fillStyle]} />
          </View>
          <Animated.View style={[styles.knob, { backgroundColor: colors.accent }, knobStyle]} />
        </View>
      </GestureDetector>
      <View style={styles.times}>
        <Text style={[styles.time, { color: colors.textFaint, fontFamily: fonts.medium }]}>{formatMs(shown)}</Text>
        <Text style={[styles.time, { color: colors.textFaint, fontFamily: fonts.medium }]}>{formatMs(duration)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  gap: {
    gap: 12,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  titleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    flexShrink: 1,
    fontSize: 26,
    letterSpacing: -0.3,
    includeFontPadding: false,
  },
  artistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  artistText: {
    flexShrink: 1,
  },
  device: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  deviceText: {
    fontSize: 12,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 12,
    paddingTop: 2,
  },
  action: {
    minHeight: 28,
    justifyContent: 'center',
  },
  actionLabel: {
    fontSize: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    maxWidth: 140,
  },
  appIcon: {
    marginTop: 4,
    marginLeft: 'auto',
  },
  sparkle: {
    marginTop: 4,
  },
  artist: {
    fontSize: 16,
    marginTop: 4,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
  },
  controlsNarrow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  artNarrow: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 14,
  },
  titleNarrow: {
    fontSize: 18,
    letterSpacing: -0.2,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  art: {
    width: 64,
    height: 64,
    borderRadius: 12,
  },
  metaText: {
    flex: 1,
    gap: 4,
  },
  album: {
    fontSize: 14,
  },
  onApp: {
    fontSize: 14,
  },
  seekWrap: {
    gap: 4,
  },
  seekHit: {
    height: 24,
    justifyContent: 'center',
  },
  track: {
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: {
    width: '100%',
    height: 3,
    transformOrigin: 'left center',
  },
  knob: {
    position: 'absolute',
    left: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    top: 6,
  },
  times: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  time: {
    fontSize: 11,
  },
});
