import { Image } from 'expo-image';
import { Monitor, Music, Smartphone } from 'lucide-react-native';
import { StyleSheet } from 'react-native';

import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { chooseMedia, useMediaSources } from '@/data/liveStore';
import { useColors } from '@/hooks/useColors';
import type { NativeMediaSession } from '@/native/notifications';
import { Chip } from '@/root/settingsParts';
import { ChipScroll } from '@/ui/ChipScroll';
import { haptics } from '@/utils/haptics';

/** Everything that's playing or paused, on this phone and on your computers, to pick which one the player is for. Nothing when there's only one. */
export function MediaSources({ current }: { current: NativeMediaSession }) {
  const sources = useMediaSources();
  if (sources.length < 2) return null;
  return (
    <ChipScroll contentContainerStyle={styles.all}>
      {sources.map(({ key, appLabel, computer }) => (
        <Chip
          key={key}
          label={appLabel}
          icon={computer ? Monitor : Smartphone}
          selected={key === current.key}
          onPress={() => {
            haptics.step();
            chooseMedia(key);
          }}
        />
      ))}
    </ChipScroll>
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
  all: { gap: 8 },
  icon: { margin: 2 },
});
