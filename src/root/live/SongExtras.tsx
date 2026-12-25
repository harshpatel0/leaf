import { ChevronRight, CloudDownload, ShieldCheck } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useServiceKey } from '@/data/connectionsStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import type { NativeMediaSession } from '@/native/notifications';
import { usePlaybackPosition } from '@/root/live/MediaPlayer';
import { useSongInfo, type LyricLine } from '@/root/live/songInfo';
import { Sheet } from '@/ui/Sheet';

/** Lines visible at once in the expanded card's lyrics window (it scrolls through the rest). */
const PREVIEW_LINES = 3;
const LINE_HEIGHT = 21;
const LINE_GAP = 4;
/** Full screen shows a taller window. */
const FULLSCREEN_HEIGHT = 360;

/** The index of the line being sung: the last one that has started. */
function currentLine(lines: LyricLine[], positionMs: number): number {
  let current = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const at = lines[i].at;
    if (at === null || at > positionMs) break;
    current = i;
  }
  return current;
}

/** The article's first paragraph (Genius separates paragraphs with a blank line). */
const firstParagraph = (text: string) => text.split(/\n\s*\n/)[0].trim();

/**
 * Under the player: the song's lyrics and a Genius overview. The lyrics sit in a small window that jumps to the
 * line being sung (when they're timed) and follows the song, and can be scrolled through; full screen has a
 * taller window. Under them: the first paragraph of Genius's article on the song, and "Read more on Genius" opens the whole article in a bottom sheet.
 */
export function SongExtras({ session, fullscreen, auto, onAllowApp }: { session: NativeMediaSession; fullscreen: boolean; auto: boolean; onAllowApp: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { info, loading, held, missing, fetchNow } = useSongInfo(session, true, auto);
  const hasGeniusKey = useServiceKey('genius') !== null;
  const [overviewOpen, setOverviewOpen] = useState(false);

  const hasNothing = !info || (!info.lyrics && !info.overview);
  if (held && hasNothing) return <FetchPrompt onFetch={fetchNow} missing={missing} appLabel={session.appLabel} onAllowApp={onAllowApp} />;
  if (loading && !info) return <ActivityIndicator size="small" color={colors.textFaint} style={styles.loading} />;
  if (!info || (!info.lyrics && !info.overview)) {
    if (!info) return null;
    // Always say why there's nothing: a failed lookup shows what failed, so it can be told from "not in any catalogue".
    return (
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        {info.problems.length > 0
          ? `Couldn’t load lyrics (${info.problems.join(', ')}). It’s tried again when the card reopens.`
          : fullscreen && !hasGeniusKey
            ? 'No lyrics found. Add a Genius key in Settings → Connections to see an overview of the song.'
            : 'No lyrics found for this song.'}
      </Text>
    );
  }

  return (
    <View style={styles.gap}>
      {held ? <FetchPrompt onFetch={fetchNow} missing={missing} appLabel={session.appLabel} onAllowApp={onAllowApp} /> : null}
      {info.lyrics ? <Lyrics key={`${session.artist ?? ''}|${session.title}`} session={session} lines={info.lyrics} fullscreen={fullscreen} /> : null}
      {info.overview ? (
        <>
          <View style={styles.about}>
            <Text style={[styles.label, { color: colors.textFaint, fontFamily: fonts.semibold }]}>About this song, from Genius</Text>
            <Text style={[styles.overviewText, { color: colors.textMuted, fontFamily: fonts.regular }]}>{firstParagraph(info.overview)}</Text>
            <Pressable style={styles.overviewRow} onPress={() => setOverviewOpen(true)} hitSlop={8}>
              <Text style={[styles.link, { color: colors.accentText, fontFamily: fonts.medium }]}>Read more on Genius</Text>
              <ChevronRight size={14} color={colors.accent} />
            </Pressable>
          </View>
          <Sheet visible={overviewOpen} onClose={() => setOverviewOpen(false)} title="About this song">
            <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetBody}>
              <Text style={[styles.overviewText, { color: colors.textMuted, fontFamily: fonts.regular }]}>{info.overview}</Text>
              {info.geniusUrl ? (
                <Pressable onPress={() => void Linking.openURL(info.geniusUrl as string)} hitSlop={8}>
                  <Text style={[styles.link, { color: colors.accentText, fontFamily: fonts.medium }]}>Open on genius.com</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </Sheet>
        </>
      ) : null}
    </View>
  );
}

/**
 * Nothing about the song has been looked up: that would send its title and artist to LRCLIB (and Genius, with a key). The button
 * does it for this song; the switch makes it automatic from then on.
 */
function FetchPrompt({ onFetch, missing, appLabel, onAllowApp }: { onFetch: () => void; missing: { lyrics: boolean; genius: boolean }; appLabel: string; onAllowApp: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.about}>
      <Pressable style={styles.overviewRow} onPress={onFetch} hitSlop={8}>
        <CloudDownload size={16} color={colors.accent} />
        <Text style={[styles.link, { color: colors.accentText, fontFamily: fonts.semibold }]}>{missing.lyrics && missing.genius ? 'Get lyrics and song summary' : missing.genius ? 'Get song summary' : 'Get lyrics'}</Text>
      </Pressable>
      <View style={styles.overviewRow}>
        <ShieldCheck size={13} color={colors.textFaint} />
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular, flexShrink: 1 }]}>
          {`Not fetched automatically - this sends the song and artist to ${missing.lyrics && missing.genius ? 'LRCLIB and Genius' : missing.genius ? 'Genius' : 'LRCLIB'}.`}
        </Text>
      </View>
      <Pressable onPress={onAllowApp} hitSlop={8}>
        <Text style={[styles.hint, { color: colors.textMuted, fontFamily: fonts.medium }]}>{`Always fetch when ${appLabel} is playing`}</Text>
      </Pressable>
    </View>
  );
}

/**
 * One line of lyrics, the one being sung (At a Glance). Only what the Media card itself would show: lyrics already on the phone,
 * or fetched because auto-fetch is on for this app. Nothing is ever sent from here (no prompt either). Not for lyrics that are
 * not timed, nor an instrumental gap.
 */
export function OneLyric({ session, auto }: { session: NativeMediaSession; auto: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { info } = useSongInfo(session, true, auto);
  const position = usePlaybackPosition(session);
  const lines = info?.lyrics;
  if (!lines || lines.length === 0 || lines[0].at === null) return null;
  const line = lines[currentLine(lines, position)]?.text;
  return line ? (
    <Text style={[styles.oneLine, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
      {line}
    </Text>
  ) : null;
}

/** How long the window takes to glide to the next line, and a line to fade between plain and highlighted. */
const GLIDE_MS = 550;
const FADE_MS = 350;
/** Left alone this long after a swipe, the window bounces back to the line being sung. */
const RETURN_AFTER_MS = 1000;
const BOUNCE_MS = 650;

/** One line: its colour (and weight of presence) fades in and out as it becomes, and stops being, the line being sung. */
function LyricText({
  text,
  isCurrent,
  fullscreen,
  onLayout,
}: {
  text: string;
  isCurrent: boolean;
  fullscreen: boolean;
  onLayout: (y: number, height: number) => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const progress = useSharedValue(isCurrent ? 1 : 0);
  useEffect(() => {
    progress.value = withTiming(isCurrent ? 1 : 0, { duration: FADE_MS, easing: Easing.out(Easing.quad) });
  }, [isCurrent, progress]);
  const animated = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [colors.textMuted, colors.accentText]),
    opacity: 0.7 + progress.value * 0.3,
  }));
  return (
    <Animated.Text
      onLayout={(e) => onLayout(e.nativeEvent.layout.y, e.nativeEvent.layout.height)}
      // A long line wraps onto the next row (it was cut off with … in the small window). The window measures each line as it is,
      // so the line being sung is still centred.
      style={[fullscreen ? styles.lineFull : styles.line, { fontFamily: isCurrent ? fonts.bold : fonts.regular }, animated]}
    >
      {text || ' '}
    </Animated.Text>
  );
}

function Lyrics({ session, lines, fullscreen }: { session: NativeMediaSession; lines: LyricLine[]; fullscreen: boolean }) {
  const timed = lines[0]?.at !== null && lines.length > 0;
  const position = usePlaybackPosition(session);
  const current = timed ? currentLine(lines, position) : -1;
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const spots = useRef<Record<number, { y: number; h: number }>>({});
  const placed = useRef(false);
  const [windowHeight, setWindowHeight] = useState(0);
  // Where the window is (followed as it's scrolled by hand too) and where it's heading: easing the second moves the first.
  const offset = useSharedValue(0);
  const target = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    offset.value = e.contentOffset.y;
  });
  useDerivedValue(() => {
    scrollTo(scroller, 0, target.value, false);
  });

  // Glides so the line being sung sits in the middle of the window - placed at once the first time, then eased line by line.
  const jump = useCallback(
    (animated: boolean, bounce = false) => {
      const spot = spots.current[current];
      if (!timed || !spot || windowHeight === 0) return;
      const y = Math.max(0, spot.y + spot.h / 2 - windowHeight / 2);
      // Start from where the window is now (it may have been scrolled by hand).
      target.value = offset.value;
      target.value = animated
        ? withTiming(y, bounce ? { duration: BOUNCE_MS, easing: Easing.out(Easing.back(1.3)) } : { duration: GLIDE_MS, easing: Easing.inOut(Easing.cubic) })
        : y;
      placed.current = true;
    },
    [current, timed, windowHeight, offset, target],
  );

  // Being swiped through: the window stays out of the way - no gliding to new lines - and once it's been left alone
  // for a second it bounces back to the line being sung.
  const swiping = useRef(false);
  const returnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestJump = useRef(jump);
  useEffect(() => {
    latestJump.current = jump;
  });
  useEffect(() => () => {
    if (returnTimer.current) clearTimeout(returnTimer.current);
  }, []);
  const holdOff = () => {
    swiping.current = true;
    if (returnTimer.current) clearTimeout(returnTimer.current);
    returnTimer.current = null;
    // Cancel a glide still under way, so the finger isn't fought.
    target.value = offset.value;
  };
  const scheduleReturn = () => {
    if (!timed) return;
    if (returnTimer.current) clearTimeout(returnTimer.current);
    returnTimer.current = setTimeout(() => {
      swiping.current = false;
      latestJump.current(true, true);
    }, RETURN_AFTER_MS);
  };

  useEffect(() => {
    if (!swiping.current) jump(placed.current);
  }, [jump]);

  const height = fullscreen ? FULLSCREEN_HEIGHT : PREVIEW_LINES * LINE_HEIGHT + (PREVIEW_LINES - 1) * LINE_GAP;

  return (
    <Animated.ScrollView
      ref={scroller}
      style={{ height }}
      contentContainerStyle={styles.lyrics}
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      onScroll={onScroll}
      onScrollBeginDrag={holdOff}
      onScrollEndDrag={scheduleReturn}
      onMomentumScrollBegin={holdOff}
      onMomentumScrollEnd={scheduleReturn}
      onLayout={(e) => setWindowHeight(e.nativeEvent.layout.height)}
    >
      {lines.map((line, index) => (
        <LyricText
          key={index}
          text={line.text}
          isCurrent={index === current}
          fullscreen={fullscreen}
          onLayout={(y, h) => {
            spots.current[index] = { y, h };
            if (index === current && !placed.current) jump(false);
          }}
        />
      ))}
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({
  oneLine: {
    fontSize: 14,
    textAlign: 'center',
  },
  gap: {
    gap: 12,
  },
  loading: {
    alignSelf: 'flex-start',
    marginVertical: 4,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
  },
  lyrics: {
    gap: LINE_GAP,
  },
  line: {
    fontSize: 15,
    lineHeight: LINE_HEIGHT,
  },
  lineFull: {
    fontSize: 18,
    lineHeight: 28,
  },
  about: {
    gap: 6,
  },
  overviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
  },
  sheetScroll: {
    flexShrink: 1,
  },
  sheetBody: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    gap: 12,
  },
  label: {
    fontSize: 11,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  overviewText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  link: {
    fontSize: 13,
  },
});
