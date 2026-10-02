import { Image } from 'expo-image';
import { ArrowDown, ArrowRight, Cast, Heart, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { usePagerGesture } from '@/context/PagerGestureContext';
import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNowSeconds } from '@/hooks/useNow';
import { invokeNotificationAction, mediaCommand, mediaCustomAction, type NativeMediaSession } from '@/native/notifications';
import { refreshMediaSoon, useMediaExtras, type MediaAction } from '@/data/liveStore';
import { useCardGesture } from '@/root/CardGestureContext';
import { SongExtras } from '@/root/live/SongExtras';
import { Marquee } from '@/ui/Marquee';
import { cleanArtist } from '@/utils/mediaArtist';
import { haptics } from '@/utils/haptics';

/** Where playback is now - extrapolated from the last report while playing, ticking each second. */
export function usePlaybackPosition(session: NativeMediaSession): number {
  const playing = session.state === 'playing';
  const now = useNowSeconds(playing);

  const elapsed = playing ? Math.max(0, now - session.capturedAt) * session.speed : 0;
  const position = session.positionMs + elapsed;
  return session.durationMs ? Math.min(session.durationMs, position) : position;
}

const pad = (n: number) => String(n).padStart(2, '0');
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
  onToggleExpanded,
}: {
  session: NativeMediaSession;
  expanded: boolean;
  /** Filling the screen: all the lyrics and the whole overview. */
  fullscreen?: boolean;
  onToggleExpanded: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const playing = session.state === 'playing' || session.state === 'buffering';
  const send = (command: 'toggle' | 'next' | 'previous' | 'open') => {
    haptics.select();
    void mediaCommand(session.key, command);
  };
  const Arrow = expanded ? ArrowDown : ArrowRight;
  const { artist, recommended } = cleanArtist(session.artist);
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  // The app's own Like button and where it's playing, borrowed from its notification.
  const extras = useMediaExtras(session);
  const press = (action: MediaAction) => {
    if (!extras) return;
    haptics.select();
    // The app flips the button itself (Like → Unlike, Shuffle on/off); it's read again soon after to show it.
    if (action.source === 'session' && action.action) void mediaCustomAction(session.key, action.action).then(refreshMediaSoon);
    else if (extras.key) void invokeNotificationAction(extras.key, action.index).then(refreshMediaSoon);
  };

  return (
    <View style={styles.gap}>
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
        <Pressable onPress={() => send('open')} style={styles.meta}>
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
          </View>
        </Pressable>
      ) : null}
      {expanded ? <SongExtras session={session} fullscreen={fullscreen} /> : null}
      {session.durationMs ? <SeekBar session={session} /> : null}
      {/* Playing on another device (Spotify Connect, a cast): said under the seek bar. */}
      {extras?.remote ? (
        <View style={styles.device}>
          <Cast size={13} color={colors.accent} strokeWidth={2.4} />
          <Text style={[styles.deviceText, { color: colors.accent, fontFamily: fonts.semibold }]} numberOfLines={1}>
            {extras.where ? `Listening on ${extras.where}` : 'Listening on another device'}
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

/** Thin progress line with the position in the accent; drag or tap to seek (when the app allows it). */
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
  const fraction = Math.min(1, Math.max(0, shown / duration));

  const toMs = (x: number) => Math.min(duration, Math.max(0, (x / Math.max(1, width)) * duration));

  let pan = Gesture.Pan()
    .runOnJS(true)
    .enabled(session.canSeek)
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .onBegin((e) => setScrub(toMs(e.x)))
    .onUpdate((e) => setScrub(toMs(e.x)))
    .onEnd((e) => {
      haptics.tick();
      void mediaCommand(session.key, 'seek', toMs(e.x));
    })
    .onFinalize(() => setScrub(null));
  if (pagerGesture) pan = pan.blocksExternalGesture(pagerGesture);
  if (cardGesture) pan = pan.blocksExternalGesture(cardGesture);

  return (
    <View style={styles.seekWrap}>
      <GestureDetector gesture={pan}>
        <View style={styles.seekHit} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
          <View style={[styles.track, { backgroundColor: colors.borderStrong }]}>
            <View style={[styles.fill, { width: `${fraction * 100}%`, backgroundColor: colors.accent }]} />
          </View>
          <View style={[styles.knob, { left: Math.max(0, fraction * width - 6), backgroundColor: colors.accent }]} />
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
    gap: 22,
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
    height: 3,
  },
  knob: {
    position: 'absolute',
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
