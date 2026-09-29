import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pin, PinOff } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { isShortcutPinned, shortcutKey, usePinnedStore } from '@/data/pinnedStore';
import { placeShortcut, removeShortcutTile } from '@/data/shortcutTiles';
import { useTilesStore } from '@/data/tilesStore';
import { useAppShortcuts } from '@/hooks/useAppShortcuts';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { hasShortcutHostPermission, launchShortcut, type NativeShortcut } from '@/native/shortcuts';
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
        Set Leaf as your home app to see this app’s shortcuts.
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
            {/* Pin it to the bottom shelf as its own tile (a Wallet card, a chat…). */}
            <ShortcutPin packageName={packageName} shortcut={shortcut} />
          </PressableSurface>
        );
      })}
    </View>
  );
}

function ShortcutPin({ packageName, shortcut }: { packageName: string; shortcut: NativeShortcut }) {
  const colors = useColors();
  const key = shortcutKey(packageName, shortcut.id);
  // A tile somewhere: on the shelf, in a folder, or in a drawer.
  const onShelf = usePinnedStore(
    (state) => isShortcutPinned(state.items, packageName, shortcut.id) || state.items.some((i) => i.kind === 'folder' && i.packageNames.includes(key)),
  );
  const inDrawer = useTilesStore((state) => state.drawers.some((d) => d.packageNames.includes(key)));
  const pinned = onShelf || inDrawer;
  return (
    <Pressable
      hitSlop={10}
      onPress={() => {
        haptics.confirm();
        const ref = { packageName, shortcutId: shortcut.id, label: shortcut.shortLabel || shortcut.longLabel, iconUri: shortcut.icon };
        if (pinned) removeShortcutTile(ref);
        else placeShortcut(ref, { kind: 'shelf' });
      }}
      style={styles.pin}
    >
      {pinned ? <PinOff size={18} color={colors.accent} /> : <Pin size={18} color={colors.textMuted} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pin: {
    padding: 4,
  },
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
