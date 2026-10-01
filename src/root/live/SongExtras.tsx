import { useMemo } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { useServiceKey } from '@/data/connectionsStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import type { NativeMediaSession } from '@/native/notifications';
import { usePlaybackPosition } from '@/root/live/MediaPlayer';
import { useSongInfo, type LyricLine } from '@/root/live/songInfo';

/** Lines shown in the card's expanded view. */
const PREVIEW_LINES = 3;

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

/**
 * Under the player: the song's lyrics and a Genius overview. Expanded: three lines of lyrics (following the
 * song when the lyrics are timed) and a short overview; full screen: all of both.
 */
export function SongExtras({ session, fullscreen }: { session: NativeMediaSession; fullscreen: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { info, loading } = useSongInfo(session, true);
  const hasGeniusKey = useServiceKey('genius') !== null;

  if (loading && !info) return <ActivityIndicator size="small" color={colors.textFaint} style={styles.loading} />;
  if (!info || (!info.lyrics && !info.overview)) {
    // Say how to get an overview only where there's room for it.
    return fullscreen && !hasGeniusKey ? (
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        No lyrics found. Add a Genius key in Settings → Connections to see an overview of the song.
      </Text>
    ) : null;
  }

  return (
    <View style={styles.gap}>
      {info.lyrics ? <Lyrics session={session} lines={info.lyrics} fullscreen={fullscreen} /> : null}
      {info.overview ? (
        <View style={styles.overview}>
          <Text style={[styles.label, { color: colors.textFaint, fontFamily: fonts.semibold }]}>About this song · Genius</Text>
          <Text style={[styles.overviewText, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={fullscreen ? undefined : 3}>
            {info.overview}
          </Text>
          {fullscreen && info.geniusUrl ? (
            <Pressable onPress={() => void Linking.openURL(info.geniusUrl as string)} hitSlop={8}>
              <Text style={[styles.link, { color: colors.accent, fontFamily: fonts.medium }]}>Read more on Genius</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Lyrics({ session, lines, fullscreen }: { session: NativeMediaSession; lines: LyricLine[]; fullscreen: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const timed = lines[0]?.at !== null && lines.length > 0;
  const position = usePlaybackPosition(session);
  const current = timed ? currentLine(lines, position) : -1;

  // Three lines: the one being sung with the one before and after. Plain lyrics: the first three.
  const shown = useMemo(() => {
    const filled = lines.filter((line) => line.text !== '');
    if (fullscreen) return lines.map((line, index) => ({ line, index }));
    if (!timed) return filled.slice(0, PREVIEW_LINES).map((line) => ({ line, index: -1 }));
    const from = Math.max(0, Math.min(current - 1, lines.length - PREVIEW_LINES));
    return lines.slice(from, from + PREVIEW_LINES).map((line, i) => ({ line, index: from + i }));
  }, [lines, fullscreen, timed, current]);

  return (
    <View style={styles.lyrics}>
      {shown.map(({ line, index }, i) => (
        <Text
          key={`${index}:${i}`}
          style={[
            fullscreen ? styles.lineFull : styles.line,
            { color: index === current ? colors.accent : colors.textMuted, fontFamily: index === current ? fonts.bold : fonts.regular },
          ]}
          numberOfLines={fullscreen ? undefined : 1}
        >
          {line.text || ' '}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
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
    gap: 4,
  },
  line: {
    fontSize: 15,
    lineHeight: 21,
  },
  lineFull: {
    fontSize: 18,
    lineHeight: 28,
  },
  overview: {
    gap: 4,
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
    marginTop: 4,
  },
});
