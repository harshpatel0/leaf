import { MusicNotes } from 'phosphor-react-native';
import { X } from 'lucide-react-native';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { currentMedia, useCurrentMedia, useLiveStore } from '@/data/liveStore';
import { computerApp } from '@/desk/players';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { MediaPlayer } from '@/root/live/MediaPlayer';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import { mediaLine } from '@/utils/mediaArtist';
import type { RootCard } from '@/data/rootStore';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';

/** What the Media card keeps in its data about looking up lyrics. */
interface MediaData {
  /** Look up lyrics and Genius summaries for every app, without asking. */
  autoLyrics?: boolean;
  /** Apps (package names) whose songs are looked up without asking. */
  autoLyricsApps?: string[];
}

/** The cover behind the card (half width, when its setting is on). */
function MediaBackdrop({ blur = 0 }: { card: RootCard; blur?: number }) {
  const art = useCurrentMedia()?.artUri;
  return art ? <Image source={{ uri: art }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} blurRadius={blur} /> : null;
}

const dataOf = (card: { data: Record<string, unknown> }) => card.data as MediaData;

/**
 * Media player card: whatever's playing (or last paused) in any app, with
 * controls and a seek bar. While it's on Root, the Live card leaves media to it.
 */
function MediaBody({ card, update, expanded, fullscreen, narrow, header, toggleExpanded }: WidgetBodyProps) {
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

  const data = dataOf(card);
  const apps = data.autoLyricsApps ?? [];
  return (
    <MediaPlayer
      session={session}
      expanded={expanded || fullscreen}
      fullscreen={fullscreen}
      narrow={narrow}
      autoLyrics={!!data.autoLyrics || apps.includes(session.packageName)}
      onAllowApp={() => update({ autoLyricsApps: [...apps.filter((pkg) => pkg !== session.packageName), session.packageName] })}
      onToggleExpanded={toggleExpanded}
    />
  );
}

/**
 * Looking up lyrics and Genius summaries sends the song and artist to those services, so it's asked for first. Here: do it for
 * every app, or only for the apps on the list (added from the "Always fetch when ... is playing" link under the button).
 */
function MediaSettings({ card, update }: WidgetSettingsProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const data = dataOf(card);
  const apps = data.autoLyricsApps ?? [];
  const installed = useInstalledAppsStore((state) => state.apps);
  const nameOf = (pkg: string) => computerApp(pkg) ?? installed.find((app) => app.packageName === pkg)?.label ?? pkg;
  return (
    <>
        <SettingRow label="Cover as background">
          <SmallButton selected={!!card.data.backdrop} onPress={() => update({ backdrop: !card.data.backdrop })}>
            <Text style={[styles.buttonLabel, { color: card.data.backdrop ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
              {card.data.backdrop ? 'On' : 'Off'}
            </Text>
          </SmallButton>
        </SettingRow>
      <SettingRow label="Fetch lyrics without asking">
        <SmallButton selected={!!data.autoLyrics} onPress={() => update({ autoLyrics: !data.autoLyrics })}>
          <Text style={[styles.buttonLabel, { color: data.autoLyrics ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
            {data.autoLyrics ? 'All apps' : 'Off'}
          </Text>
        </SmallButton>
      </SettingRow>
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Off: the card asks first, since looking a song up sends its name and artist to LRCLIB (and Genius, with a key). Songs already kept on the phone never ask.
      </Text>
      <Text style={[styles.hint, { color: colors.textMuted, fontFamily: fonts.medium }]}>Apps that don’t need asking</Text>
      {apps.length === 0 ? (
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          None yet. Tap “Always fetch when an app is playing” under the Get lyrics button to add one.
        </Text>
      ) : (
        apps.map((pkg) => (
          <View key={pkg} style={styles.appRow}>
            <Text style={[styles.appName, { color: colors.text, fontFamily: fonts.regular }]} numberOfLines={1}>
              {nameOf(pkg)}
            </Text>
            <Pressable hitSlop={10} onPress={() => update({ autoLyricsApps: apps.filter((p) => p !== pkg) })}>
              <X size={16} color={colors.textMuted} />
            </Pressable>
          </View>
        ))
      )}
    </>
  );
}

export const mediaWidget: WidgetDefinition = {
  type: 'media',
  half: true,
  name: 'Media',
  Icon: MusicNotes,
  title: () => 'Media',
  Body: MediaBody,
  Backdrop: MediaBackdrop,
  Settings: MediaSettings,
  summary: () => {
    const { media, chosen } = useLiveStore.getState();
    const session = currentMedia(media, chosen);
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
  hint: {
    fontSize: 12,
    lineHeight: 17,
    paddingHorizontal: 4,
    paddingTop: 4,
  },
  buttonLabel: {
    fontSize: 13,
  },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  appName: {
    flex: 1,
    fontSize: 14,
  },
});
