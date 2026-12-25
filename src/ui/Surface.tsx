import { FrostView } from 'frost-module';
import { createContext, useContext } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';

import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { accentParts, baseStyle, CARD_FILLS, colourfulParts, isColourful, isLightTheme, youParts, type AccentTone, SEE_THROUGH_CARD, type SurfaceMaterial, type SurfaceStyle, type ThemeId } from '@/consts/colors';
import { useBlurTarget } from '@/context/BlurTargetContext';
import { useBackgroundUri } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import { paletteFor, useColors, useIsLightTheme, useSeeThrough, useThemeVariant } from '@/hooks/useColors';

export type { SurfaceMaterial };

const PRESSED_ON_ACCENT = 'rgba(0, 0, 0, 0.12)';

export interface Paint {
  /** Solid/translucent fill, or the tint over a blur. */
  color: string;
  /** When set, blur Canopy's background under `color` with this tint. */
  blurTint: 'dark' | 'light' | 'default' | null;
  border: string;
  /** Extra layer shown while pressed (for fills that can't just swap color). */
  pressedOverlay?: string;
  /** Aurora: two colours drifting from the top left to the bottom right, over `color`. */
  gradient?: [string, string];
}

/**
 * Whether frost is drawn here. Off-screen pages (and hidden veils) turn it
 * off, which skips even the cheap per-frame position check. Default on
 * (sheets, overlays, anything not on a page).
 */
export const BlurActiveContext = createContext(true);

/**
 * True inside a Root card. Fields, chips and tiles (`inset`) that sit on a card's frosted glass are painted
 * like the app drawer's tiles instead of solid black, so the card's glass shows through them.
 * Everywhere else (sheets, Settings) `inset` stays the solid material.
 */
export const OnCardContext = createContext(false);

/**
 * The veil expo-blur used to lay over its blur for each tint (at intensity 60),
 * kept so frost looks as it did.
 */
export const FROST_VEIL = {
  dark: 'rgba(25, 25, 25, 0.41)',
  light: 'rgba(249, 249, 249, 0.47)',
  default: 'rgba(255, 255, 255, 0.26)',
} as const;

const paintCache = new Map<string, Paint>();

/** Material → paint for a theme, style, accent and whether frosting is possible. Cached: every tile shares a few objects. */
export function paintFor(
  material: SurfaceMaterial,
  pressed: boolean,
  theme: ThemeId,
  surfaceStyle: SurfaceStyle,
  accent: string,
  canFrost: boolean,
  seeThrough: boolean,
  onCard: boolean,
  seed: string,
): Paint {
  const key = `${theme === 'you' || theme === 'accent' ? seed : ''}|${material}|${pressed ? 1 : 0}|${theme}|${surfaceStyle}|${accent}|${canFrost ? 1 : 0}|${seeThrough ? 1 : 0}|${onCard ? 1 : 0}`;
  const cached = paintCache.get(key);
  if (cached) return cached;
  const colors = paletteFor(theme, surfaceStyle, accent, seeThrough, seed);
  const base = baseStyle(surfaceStyle);
  // Aurora and Pastel: tinted from the accent, no blur (so they are also lighter to draw than Glass).
  const light = isLightTheme(theme, seed as AccentTone);
  const colourful = isColourful(surfaceStyle) ? colourfulParts(surfaceStyle, accent, light) : null;
  const press = light ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.08)';
  let paint: Paint;
  switch (material) {
    case 'card': {
      if (colourful) {
        paint = { color: colourful.card.fill, blurTint: null, border: colourful.card.border, gradient: colourful.card.gradient, pressedOverlay: pressed ? press : undefined };
        break;
      }
      const you = theme === 'you' ? youParts(seed) : theme === 'accent' ? accentParts(accent, seed as AccentTone) : null;
      const fill = you ? you.card[base] : CARD_FILLS[theme][base];
      const blur = fill.blurTint !== null && canFrost;
      // See-through: nothing to blur, so a firm tint keeps text on it readable.
      const seeThroughTint = seeThrough ? (you?.seeThroughCard ?? SEE_THROUGH_CARD[theme]) : undefined;
      paint = {
        color: blur ? fill.tint : (seeThroughTint ?? fill.fallback),
        blurTint: blur ? fill.blurTint : null,
        border: fill.border,
        pressedOverlay: pressed ? colors.glassHairline : undefined,
      };
      break;
    }
    case 'tile':
      // Never a live blur: grids put dozens of tiles on screen and each blur view
      // re-blurs the background every frame. Glass tiles are translucent instead.
      paint = { color: pressed ? colors.tilePressed : colors.tile, blurTint: null, border: colors.tileBorder, gradient: pressed ? undefined : colourful?.tileGradient };
      break;
    case 'sheet':
      paint = { color: colors.surface, blurTint: null, border: 'transparent' };
      break;
    case 'inset':
      if (onCard) {
        // On a card's glass, made like the app drawer's tiles: translucent in Glass, flat in Classic - never a solid black slab.
        paint = { color: pressed ? colors.tilePressed : colors.tile, blurTint: null, border: colors.tileBorder };
      } else {
        paint = { color: pressed ? colors.tilePressed : colors.surfaceElevated, blurTint: null, border: 'transparent' };
      }
      break;
    case 'accent':
      paint = {
        color: colors.accentText,
        blurTint: null,
        border: 'transparent',
        pressedOverlay: pressed ? PRESSED_ON_ACCENT : undefined,
      };
      break;
  }
  paintCache.set(key, paint);
  return paint;
}

/** Resolves a material to paint for the current theme, tile style, blur setting and press state - one store subscription. */
function usePaint(material: SurfaceMaterial, pressed: boolean): Paint {
  // Frost only what's drawn on top - the background picture itself stays sharp.
  // Needs a Leaf-drawn background to blur (Android can't blur the system wallpaper).
  const hasBlurTarget = useBlurTarget() !== null;
  const seeThrough = useSeeThrough();
  // Plain property reads: every surface on screen re-runs its selectors on any uiStore
  // change (each page swipe), so building paintFor's cache key there was hundreds of strings.
  const theme = useUiStore((state) => state.theme);
  const surfaceStyle = useUiStore((state) => state.surfaceStyle);
  const accent = useUiStore((state) => state.accent);
  const blurEnabled = useUiStore((state) => state.blurEnabled);
  const onCard = useContext(OnCardContext);
  const seed = useThemeVariant();
  return paintFor(material, pressed, theme, surfaceStyle, accent, blurEnabled && hasBlurTarget, seeThrough, onCard, seed);
}

/**
 * The material layer on its own: fills its parent absolutely, draws blur /
 * tint / solid + hairline edge, and ignores touches. Surface and
 * PressableSurface put it behind their children; use it directly only when a
 * component must own its container.
 */
export function SurfaceFill({
  material,
  pressed = false,
  borderRadius,
  color,
}: {
  material: SurfaceMaterial;
  pressed?: boolean;
  borderRadius?: number;
  /** Overrides the material's fill color (keeps its blur and edge). */
  color?: string;
}) {
  const paint = usePaint(material, pressed);
  const frostActive = useContext(BlurActiveContext);
  const shape = { borderRadius, overflow: 'hidden' as const };

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape]}>
      {paint.blurTint ? <Frost tint={paint.blurTint} active={frostActive} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: color ?? paint.color }]} />
      {paint.gradient && !color ? <Drift from={paint.gradient[0]} to={paint.gradient[1]} /> : null}
      {paint.pressedOverlay ? <View style={[StyleSheet.absoluteFill, { backgroundColor: paint.pressedOverlay }]} /> : null}
      {paint.border !== 'transparent' ? (
        <View style={[StyleSheet.absoluteFill, shape, styles.edge, { borderColor: paint.border }]} />
      ) : null}
    </View>
  );
}

/** Aurora's colour drifting corner to corner. One svg per surface; only drawn in the Aurora style. */
export function Drift({ from, to }: { from: string; to: string }) {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="aurora" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#aurora)" />
    </Svg>
  );
}

/**
 * Frosted glass: this surface's slice of a blurred copy of the background
 * (made once - see FrostView), then what the background has over it and
 * expo-blur's old veil. No live blur: a screenful of those re-blurred the
 * whole screen per surface per frame and made scrolling stutter.
 */
function Frost({ tint, active }: { tint: 'dark' | 'light' | 'default'; active: boolean }) {
  const uri = useBackgroundUri();
  const colors = useColors();
  return (
    <>
      <FrostView source={active ? uri : null} style={StyleSheet.absoluteFill} />
      {/* The page tint the background is drawn under (Classic), so the frost matches it. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: FROST_VEIL[tint] }]} />
    </>
  );
}

/**
 * A frosted veil for the whole screen behind a menu: the blurred background (when Leaf draws one and blur is on)
 * under a tint - dark on the dark themes, light on the light ones. Without a background to blur it's the tint alone,
 * a little firmer, so what's behind it still recedes.
 */
export function BlurOverlay({ style }: { style?: StyleProp<ViewStyle> }) {
  const uri = useBackgroundUri();
  const hasBlurTarget = useBlurTarget() !== null;
  const blurEnabled = useUiStore((state) => state.blurEnabled);
  const light = useIsLightTheme();
  const frosted = blurEnabled && hasBlurTarget;
  const tint = light ? (frosted ? 'rgba(248, 248, 246, 0.58)' : 'rgba(248, 248, 246, 0.82)') : frosted ? 'rgba(10, 10, 10, 0.55)' : 'rgba(10, 10, 10, 0.8)';
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      {frosted ? <FrostView source={uri} style={StyleSheet.absoluteFill} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} />
    </View>
  );
}

interface SurfaceBaseProps {
  /** What it's made of - see SurfaceMaterial. Default `card`. */
  material?: SurfaceMaterial;
  /** Corner radius. Default 0 - shape is the caller's choice, like size and content. */
  radius?: number;
  /** Overrides the material's fill color (e.g. a custom tint). */
  color?: string;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * The one base surface everything is built on - cards, tiles, sheets, bars,
 * fields. It only paints a material behind its children; size, layout and
 * content are entirely the caller's. Theme, Classic/Glass and blur rules live
 * here and nowhere else.
 */
export function Surface({
  material = 'card',
  radius = 0,
  color,
  style,
  children,
  ...viewProps
}: SurfaceBaseProps & Omit<ViewProps, 'style' | 'children'>) {
  return (
    <View {...viewProps} style={[{ borderRadius: radius }, styles.clip, style]}>
      <SurfaceFill material={material} borderRadius={radius} color={color} />
      {children}
    </View>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A Surface that's also a button: shows the material's pressed state while held, and gives a little under the finger,
 * springing back on release (on the UI thread, so it keeps up however busy the press makes the app).
 */
export function PressableSurface({
  material = 'inset',
  radius = 0,
  color,
  style,
  children,
  squash = 0.96,
  onPressIn,
  onPressOut,
  ...pressableProps
}: SurfaceBaseProps &
  Omit<PressableProps, 'style' | 'children'> & {
    /** Its size while held (1: it doesn't move). */
    squash?: number;
  }) {
  const scale = useSharedValue(1);
  const squashStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      {...pressableProps}
      onPressIn={(e) => {
        scale.value = withTiming(squash, { duration: 90 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withSpring(1, { damping: 11, stiffness: 320, mass: 0.6 });
        onPressOut?.(e);
      }}
      style={[{ borderRadius: radius }, styles.clip, style, squashStyle]}
    >
      {({ pressed }) => (
        <>
          <SurfaceFill material={material} pressed={pressed} borderRadius={radius} color={color} />
          {children}
        </>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  edge: {
    borderWidth: StyleSheet.hairlineWidth,
  },
});
