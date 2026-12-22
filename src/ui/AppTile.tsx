import { Image } from 'expo-image';
import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import type { TileStyle } from '@/data/tilesStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useIconEpoch } from '@/hooks/useIconEpoch';
import { LockTexture } from '@/ui/LockTexture';
import { PressableSurface, Surface } from '@/ui/Surface';
import { createStyles } from '@/ui/styles';

export interface TileChip {
  key: string;
  label: string;
  onPress: () => void;
}

interface AppTileProps {
  label: string;
  iconUri: string | null;
  /** Small secondary line under the label, e.g. usage time ("26min"). */
  caption?: string;
  hasNotification?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Classic (surface fill), Highlight (a brighter tile) or Marker (filled with the accent). */
  tileStyle?: TileStyle;
  /** Locked apps show the accent fingerprint texture. */
  locked?: boolean;
  /** Seeds the lock pattern - pass the package name. */
  seed?: string;
  /** Tile height in px. Omit for a square that sizes to its parent's width. */
  size?: number;
  /** Two-column layout: icon + name on top, shortcut chips along the bottom. */
  wide?: boolean;
  chips?: TileChip[];
}

/**
 * Ratio's app tile. Square: centered icon, label, usage caption, accent dot for
 * notifications. Wide: icon and name on a top row with shortcut chips below.
 * Fill follows the surface style setting (Classic / Glass) unless the app has
 * its own tile style (Highlight / Marker).
 */
export const AppTile = memo(function AppTile({
  label,
  iconUri,
  caption,
  hasNotification = false,
  onPress,
  onLongPress,
  tileStyle = 'classic',
  locked = false,
  seed,
  size,
  wide = false,
  chips,
}: AppTileProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  // A gentle squash while pressed, springing back on release.
  const squash = useSharedValue(1);
  const squashStyle = useAnimatedStyle(() => ({ transform: [{ scale: squash.value }] }));

  // Marker = filled with the accent (dark/light ink on top); Highlight = a brighter tile.
  const onAccent = tileStyle === 'marker';
  const ink = onAccent ? colors.accentInk : colors.text;
  const faint = onAccent ? colors.accentInk : colors.textFaint;
  const dotColor = onAccent ? colors.accentInk : colors.accent;

  const iconEpoch = useIconEpoch();
  const icon = iconUri ? (
    <Image
      key={iconEpoch}
      source={{ uri: iconUri }}
      style={wide ? styles.wideIcon : styles.icon}
      contentFit="contain"
      cachePolicy="memory-disk"
      recyclingKey={iconUri}
      transition={0}
    />
  ) : (
    <View style={[wide ? styles.wideIcon : styles.icon, styles.iconFallback, { backgroundColor: colors.surfaceElevated }]}>
      <Text style={[styles.iconFallbackText, { color: colors.text, fontFamily: fonts.medium }]}>
        {label.charAt(0).toUpperCase()}
      </Text>
    </View>
  );

  const captionText = caption ? (
    <Text
      style={[styles.caption, { color: faint, fontFamily: fonts.regular }, onAccent && styles.captionOnAccent]}
      numberOfLines={1}
    >
      {caption}
    </Text>
  ) : null;

  return (
    <Animated.View style={squashStyle}>
    <PressableSurface
      onPressIn={() => {
        squash.value = withTiming(0.94, { duration: 90 });
      }}
      onPressOut={() => {
        squash.value = withSpring(1, { damping: 11, stiffness: 320, mass: 0.6 });
      }}
      material={onAccent ? 'accent' : 'tile'}
      color={tileStyle === 'highlight' ? colors.tileBright : undefined}
      radius={TILE_RADIUS}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={[styles.tile, size ? { height: size } : styles.square]}
    >
      {locked ? <LockTexture seed={seed ?? label} color={onAccent ? colors.accentInk : colors.accent} /> : null}

      {wide ? (
        <View style={styles.wideBody}>
          <View style={styles.wideTop}>
            {icon}
            <View style={styles.wideText}>
              <Text style={[styles.wideLabel, { color: ink, fontFamily: fonts.medium }]} numberOfLines={1}>
                {label}
              </Text>
              {captionText}
            </View>
          </View>
          {chips && chips.length > 0 ? (
            <View style={styles.chips}>
              {chips.slice(0, 2).map((chip) => (
                <Pressable
                  key={chip.key}
                  onPress={chip.onPress}
                  hitSlop={4}
                  style={({ pressed }) => [
                    styles.chip,
                    { borderColor: onAccent ? colors.accentInk : colors.borderStrong },
                    pressed && { backgroundColor: onAccent ? 'rgba(0,0,0,0.12)' : colors.tilePressed },
                  ]}
                >
                  <Text style={[styles.chipLabel, { color: ink, fontFamily: fonts.regular }]} numberOfLines={1}>
                    {chip.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : (
        <>
          {icon}
          <Text style={[styles.label, { color: ink, fontFamily: fonts.regular }]} numberOfLines={2} ellipsizeMode="tail">
            {label}
          </Text>
          {captionText}
        </>
      )}

      {hasNotification ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
    </PressableSurface>
    </Animated.View>
  );
});

/** Placeholder with the same footprint as a tile - shown before the app list first loads. */
export function AppTileSkeleton() {
  return <Surface material="tile" radius={TILE_RADIUS} style={[styles.tile, styles.square]} />;
}

const TILE_RADIUS = 14;
/** Tiles are a little taller than wide. */
export const TILE_HEIGHT_RATIO = 1.15;

const styles = createStyles({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    gap: 5,
  },
  square: {
    aspectRatio: 1 / TILE_HEIGHT_RATIO,
  },
  icon: {
    width: '44%',
    aspectRatio: 1,
  },
  iconFallback: {
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconFallbackText: {
    fontSize: 15,
  },
  label: {
    fontSize: 10.5,
    lineHeight: 12.5,
    textAlign: 'center',
  },
  caption: {
    fontSize: 9,
    marginTop: -3,
  },
  captionOnAccent: {
    opacity: 0.6,
  },
  dot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  wideBody: {
    alignSelf: 'stretch',
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingVertical: 10,
  },
  wideTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  wideIcon: {
    width: 26,
    height: 26,
  },
  wideText: {
    flex: 1,
    gap: 2,
  },
  wideLabel: {
    fontSize: 12,
  },
  chips: {
    flexDirection: 'row',
    gap: 6,
  },
  chip: {
    flex: 1,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  chipLabel: {
    fontSize: 10,
  },
});
