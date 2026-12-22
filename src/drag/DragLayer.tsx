import { FolderMinus, Pin, PinOff, Trash2 } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_BAR_SPACE, PAGE_GUTTER } from '@/consts/layout';
import { folderOf, isAppPinned, isShortcutKey, shelfKey, usePinnedStore } from '@/data/pinnedStore';
import { isFolderKey } from '@/data/shelfUiStore';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { DEFAULT_TILE_SETTINGS, findDrawerOf, useTilesStore } from '@/data/tilesStore';
import { dragX, dragY, registerDropTarget, useDragStore, type DragItem } from '@/drag/dragStore';
import { useColors } from '@/hooks/useColors';
import { useOnReturn } from '@/hooks/useOnReturn';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useLook } from '@/interface/current';
import { INTERFACES } from '@/interface/registry';
import { AppTile } from '@/ui/AppTile';
import { Surface } from '@/ui/Surface';

const ZONE_PRIORITY = 2;

/**
 * Everything a drag draws over the app: the tile under your finger, the
 * options along the top (Uninstall, Remove from drawer, Unpin) and the pin
 * zone along the bottom. Sits above sheets and the bar.
 */
export function DragLayer() {
  const drag = useDragStore((state) => state.drag);
  // A hold or drag cut short by Leaf going to the background (an app opened mid-gesture) would
  // otherwise leave page swipes standing aside and a ghost tile on screen until restart.
  useOnReturn(() => {
    const { holding, drag: current, hover } = useDragStore.getState();
    if (holding || current || hover) useDragStore.setState({ holding: false, drag: null, hover: null });
  });
  if (!drag) return null;
  return <ActiveDrag drag={drag} />;
}

function ActiveDrag({ drag }: { drag: DragItem }) {
  const insets = useSafeAreaInsets();
  const { renderDragTile } = INTERFACES[useLook().id];
  const hover = useDragStore((state) => state.hover);
  // On the shelf already - an app, a shortcut tile or a folder there (or inside a folder):
  // no "Pin to Tiles" (it would also sit over the shelf and block rearranging it).
  const pinned = usePinnedStore(
    (state) =>
      drag.source.kind === 'pinned' ||
      isAppPinned(state.items, drag.pkg) ||
      state.items.some((item) => shelfKey(item) === drag.pkg) ||
      !!folderOf(state.items, drag.pkg),
  );
  // Shortcuts and folders aren't apps: nothing to uninstall.
  // System apps can't be uninstalled either, and Leaf can't disable them: no zone.
  const isSystemApp = useInstalledAppsStore((state) => state.apps.find((a) => a.packageName === drag.pkg)?.isSystem === true);
  const isApp = !isShortcutKey(drag.pkg) && !isFolderKey(drag.pkg) && !isSystemApp;
  const inDrawer = useTilesStore((state) => findDrawerOf(state.drawers, drag.pkg) !== null);
  const style = useTilesStore((state) => state.tileSettings[drag.pkg]?.style ?? DEFAULT_TILE_SETTINGS.style);

  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dragX.value - drag.grabX }, { translateY: dragY.value - drag.grabY }, { scale: 1.08 }],
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(100)} style={[styles.top, { top: insets.top + 8 }]}>
        {isApp ? <Zone id="zone:uninstall" label="Uninstall" danger active={hover === 'zone:uninstall'} icon={Trash2} /> : null}
        {inDrawer ? <Zone id="zone:remove" label="Remove from drawer" active={hover === 'zone:remove'} icon={FolderMinus} /> : null}
        {pinned ? <Zone id="zone:unpin" label="Unpin" active={hover === 'zone:unpin'} icon={PinOff} /> : null}
      </Animated.View>

      {pinned ? null : (
        <Animated.View
          entering={FadeIn.duration(140)}
          exiting={FadeOut.duration(100)}
          style={[styles.bottom, { bottom: insets.bottom + BOTTOM_BAR_SPACE + 4 }]}
        >
          <Zone id="zone:pin" label="Pin to Tiles" active={hover === 'zone:pin'} icon={Pin} tall />
        </Animated.View>
      )}

      <Animated.View style={[styles.float, { width: drag.width, height: drag.height }, floatStyle]}>
        {renderDragTile ? renderDragTile(drag) : <AppTile label={drag.label} iconUri={drag.iconUri} tileStyle={style} size={drag.height} />}
      </Animated.View>
    </View>
  );
}

function Zone({
  id,
  label,
  icon: Icon,
  active,
  danger,
  tall,
}: {
  id: string;
  label: string;
  icon: React.ComponentType<{ size: number; color: string }>;
  active: boolean;
  danger?: boolean;
  tall?: boolean;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const tint = danger ? colors.danger : colors.accent;
  const ink = active ? (danger ? '#fff' : colors.accentInk) : colors.text;
  return (
    <View ref={(view) => registerDropTarget(id, view, ZONE_PRIORITY)} collapsable={false} style={[styles.zoneWrap, tall && styles.zoneTall]}>
      <Surface
        material={active && !danger ? 'accent' : 'card'}
        color={active && danger ? tint : undefined}
        radius={tall ? 24 : 20}
        style={[styles.zone, tall && styles.zoneTall]}
      >
        <Icon size={18} color={active ? ink : danger ? colors.danger : colors.text} />
        <Text style={[styles.zoneLabel, { color: active ? ink : danger ? colors.danger : colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
          {label}
        </Text>
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    position: 'absolute',
    left: PAGE_GUTTER,
    right: PAGE_GUTTER,
    flexDirection: 'row',
    gap: 8,
  },
  bottom: {
    position: 'absolute',
    left: PAGE_GUTTER,
    right: PAGE_GUTTER,
  },
  zoneWrap: {
    flex: 1,
    height: 56,
  },
  zone: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 10,
  },
  zoneTall: {
    height: 72,
  },
  zoneLabel: {
    fontSize: 13,
    flexShrink: 1,
  },
  float: {
    position: 'absolute',
    left: 0,
    top: 0,
    opacity: 0.95,
  },
});
