import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useAppShortcuts } from '@/hooks/useAppShortcuts';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { hasShortcutHostPermission, launchShortcut } from '@/native/shortcuts';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/**
 * Every shortcut an app exposes (New tab, a contact, Compose…) as rows with their icons.
 * Android only shares these with the default home app, so until Canopy is set
 * as home this explains that instead.
 */
export function AppShortcuts({ packageName, onLaunched }: { packageName: string; onLaunched: () => void }) {
  const shortcuts = useAppShortcuts(packageName);
  const appIcon = useInstalledAppsStore((state) => state.apps.find((app) => app.packageName === packageName)?.iconUri ?? null);
  const colors = useColors();
  const fonts = useFontFamily();
  const [isHost, setIsHost] = useState(true);

  useEffect(() => {
    let cancelled = false;
    hasShortcutHostPermission()
      .then((granted) => !cancelled && setIsHost(granted))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [packageName]);

  if (!isHost) {
    return (
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Set Canopy as your home app to see this app’s shortcuts.
      </Text>
    );
  }
  const enabled = shortcuts.filter((s) => s.isEnabled);
  if (enabled.length === 0) return null;

  return (
    <View style={styles.list}>
      <Text style={[styles.heading, { color: colors.textFaint, fontFamily: fonts.medium }]}>Shortcuts</Text>
      {enabled.map((shortcut) => {
        const icon = shortcut.icon ?? appIcon;
        return (
          <PressableSurface
            key={shortcut.id}
            material="inset"
            radius={16}
            style={styles.row}
            onPress={() => {
              haptics.select();
              void launchShortcut(packageName, shortcut.id);
              onLaunched();
            }}
          >
            {icon ? <Image source={{ uri: icon }} style={styles.icon} contentFit="contain" transition={0} /> : <View style={styles.icon} />}
            <Text style={[styles.label, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
              {shortcut.longLabel || shortcut.shortLabel}
            </Text>
          </PressableSurface>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    height: 48,
    paddingHorizontal: 14,
  },
  icon: {
    width: 26,
    height: 26,
  },
  label: {
    flex: 1,
    fontSize: 15,
  },
  heading: {
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 6,
    paddingTop: 4,
  },
  hint: {
    fontSize: 12,
    textAlign: 'center',
  },
});
