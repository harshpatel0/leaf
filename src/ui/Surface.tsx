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

import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import type { SurfaceMaterial } from '@/consts/colors';
import { useBlurTarget } from '@/context/BlurTargetContext';
import { useBackgroundUri } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import { paletteFor, useColors, useIsLightTheme, useSeeThrough, useThemeVariant } from '@/hooks/useColors';
import { corner, lookFor } from '@/interface/current';
import type { InterfaceId, Paint, PaintContext } from '@/interface/types';

export type { SurfaceMaterial };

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
const FROST_VEIL = {
  dark: 'rgba(25, 25, 25, 0.41)',
  light: 'rgba(249, 249, 249, 0.47)',
  default: 'rgba(255, 255, 255, 0.26)',
} as const;

const paintCache = new Map<string, Paint>();

/** Material → paint, from the active interface style's look. Cached: every tile shares a few objects. */
function paintFor(interfaceId: InterfaceId, material: SurfaceMaterial, ctx: PaintContext): Paint {
  const { pressed, theme, surfaceStyle, accent, seed, canFrost, seeThrough, onCard } = ctx;
  const key = `${interfaceId}|${theme === 'you' || theme === 'accent' ? seed : ''}|${material}|${pressed ? 1 : 0}|${theme}|${surfaceStyle}|${accent}|${canFrost ? 1 : 0}|${seeThrough ? 1 : 0}|${onCard ? 1 : 0}`;
  const cached = paintCache.get(key);
  if (cached) return cached;
  const paint = lookFor(interfaceId).paint(material, paletteFor(interfaceId, ctx), ctx);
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
  const interfaceId = useUiStore((state) => state.interfaceId);
  const theme = useUiStore((state) => state.theme);
  const surfaceStyle = useUiStore((state) => state.surfaceStyle);
  const accent = useUiStore((state) => state.accent);
  const blurEnabled = useUiStore((state) => state.blurEnabled);
  const onCard = useContext(OnCardContext);
  const seed = useThemeVariant();
  return paintFor(interfaceId, material, { pressed, theme, surfaceStyle, accent, seed, canFrost: blurEnabled && hasBlurTarget, seeThrough, onCard });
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
  const shape = { borderRadius: borderRadius === undefined ? undefined : corner(borderRadius), overflow: 'hidden' as const };

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape]}>
      {paint.cutout ? <Cutout active={frostActive} /> : null}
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
function Drift({ from, to }: { from: string; to: string }) {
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
 * A window onto the background picture: this surface's own slice of it, sharp, as if the page were cut away here.
 * The picture stays put while the surface scrolls and swipes over it. Draws nothing without a Leaf background.
 */
export function Cutout({ active = true }: { active?: boolean }) {
  const uri = useBackgroundUri();
  return <FrostView sharp source={active ? uri : null} style={StyleSheet.absoluteFill} />;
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
 * content are entirely the caller's. How each material looks is up to the active
 * interface style (`paint` in its look).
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
    <View {...viewProps} style={[{ borderRadius: corner(radius) }, styles.clip, style]}>
      <SurfaceFill material={material} borderRadius={radius} color={color} />
      {children}
    </View>
  );
}

/** A Surface that's also a button: shows the material's pressed state while held. */
export function PressableSurface({
  material = 'inset',
  radius = 0,
  color,
  style,
  children,
  ...pressableProps
}: SurfaceBaseProps & Omit<PressableProps, 'style' | 'children'>) {
  return (
    <Pressable {...pressableProps} style={[{ borderRadius: corner(radius) }, styles.clip, style]}>
      {({ pressed }) => (
        <>
          <SurfaceFill material={material} pressed={pressed} borderRadius={radius} color={color} />
          {children}
        </>
      )}
    </Pressable>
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
