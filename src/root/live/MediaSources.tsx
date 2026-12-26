import { Image } from 'expo-image';
import { Monitor, Music, Pause, Play } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { chooseMedia, useMediaSources } from '@/data/liveStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { mediaCommand, type NativeMediaSession } from '@/native/notifications';
import { haptics } from '@/utils/haptics';

/** Everything that's playing or paused, on this phone and on your computers, to pick which one the player is for. Nothing when there's only one. */
export function MediaSources({ current, narrow = false }: { current: NativeMediaSession; narrow?: boolean }) {
  const sources = useMediaSources();
  const colors = useColors();
  const fonts = useFontFamily();
  if (sources.length < 2) return null;
  return (
    <View style={styles.all} accessibilityRole="radiogroup">
      <Text style={[styles.heading, { color: colors.textMuted, fontFamily: fonts.semibold }]}>Audio source</Text>
      {sources.map((session) => (
        <Source key={session.key} session={session} chosen={session.key === current.key} narrow={narrow} />
      ))}
    </View>
  );
}

function Source({ session, chosen, narrow }: { session: NativeMediaSession; chosen: boolean; narrow: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const playing = session.state === 'playing' || session.state === 'buffering';
  const Button = playing ? Pause : Play;
  const tint = chosen ? colors.accent : colors.textMuted;
  return (
    <Pressable
      onPress={() => {
        haptics.step();
        chooseMedia(session.key);
      }}
      style={[styles.row, { borderColor: chosen ? colors.accent : colors.border }]}
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      accessibilityLabel={`${session.appLabel} on ${session.device ?? 'this phone'}, ${session.title}`}
    >
      <SourceIcon session={session} size={24} />
      <View style={styles.text}>
        <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
          {session.appLabel}
          {narrow ? null : <Text style={{ color: colors.textFaint, fontFamily: fonts.medium }}>{`   ${session.device ?? 'This phone'}`}</Text>}
        </Text>
        <Text style={[styles.title, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={1}>
          {session.title}
        </Text>
      </View>
      <Pressable
        hitSlop={10}
        onPress={() => {
          haptics.step();
          void mediaCommand(session.key, 'toggle');
        }}
        accessibilityLabel={`${playing ? 'Pause' : 'Play'} ${session.appLabel}`}
      >
        <Button size={18} color={tint} fill={tint} strokeWidth={0} />
      </Pressable>
    </Pressable>
  );
}

/** The app's icon, or a screen for one on a computer. */
export function SourceIcon({ session, size }: { session: NativeMediaSession; size: number }) {
  const colors = useColors();
  const icon = useInstalledAppsStore((state) => (session.computer ? null : (state.apps.find((app) => app.packageName === session.packageName)?.iconUri ?? null)));
  if (icon) return <Image source={{ uri: icon }} style={{ width: size, height: size, borderRadius: size / 4 }} contentFit="cover" transition={0} />;
  const Icon = session.computer ? Monitor : Music;
  return <Icon size={size - 4} color={colors.textMuted} strokeWidth={2.2} style={styles.icon} />;
}

const styles = StyleSheet.create({
  all: { gap: 6 },
  heading: { fontSize: 12, marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 10 },
  text: { flex: 1, minWidth: 0 },
  name: { fontSize: 13 },
  title: { fontSize: 12, marginTop: 1 },
  icon: { margin: 2 },
});
