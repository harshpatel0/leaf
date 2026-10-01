import { MusicNotes } from 'phosphor-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { useCurrentMedia, useLiveStore } from '@/data/liveStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { MediaPlayer } from '@/root/live/MediaPlayer';
import { mediaLine } from '@/utils/mediaArtist';
import type { WidgetBodyProps, WidgetDefinition } from '@/root/types';

/**
 * Media player card: whatever's playing (or last paused) in any app, with
 * controls and a seek bar. While it's on Root, the Live card leaves media to it.
 */
function MediaBody({ expanded, fullscreen, header, toggleExpanded }: WidgetBodyProps) {
  const session = useCurrentMedia();
  const hasAccess = useLiveStore((state) => state.hasAccess);
  const colors = useColors();
  const fonts = useFontFamily();

  if (!session) {
    return (
      <View style={styles.gap}>
        {header}
        <Text style={[styles.empty, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          {hasAccess
            ? 'Nothing playing. Start music, a podcast or a video and it shows up here.'
            : 'Needs Notification access (Settings → Access) to see what’s playing.'}
        </Text>
      </View>
    );
  }

  return <MediaPlayer session={session} expanded={expanded || fullscreen} fullscreen={fullscreen} onToggleExpanded={toggleExpanded} />;
}

export const mediaWidget: WidgetDefinition = {
  type: 'media',
  name: 'Media',
  Icon: MusicNotes,
  title: () => 'Media',
  Body: MediaBody,
  summary: () => {
    const session = useLiveStore.getState().media[0];
    return session ? mediaLine(session.title, session.artist) : 'Nothing playing';
  },
};

const styles = StyleSheet.create({
  gap: {
    gap: 10,
  },
  empty: {
    fontSize: 14,
    lineHeight: 20,
  },
});
