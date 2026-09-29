import { BlurView } from 'expo-blur';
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

import { CARD_FILLS, SEE_THROUGH_CARD, type SurfaceMaterial, type SurfaceStyle, type ThemeId } from '@/consts/colors';
import { useBlurTarget } from '@/context/BlurTargetContext';
import { useUiStore } from '@/data/uiStore';
import { paletteFor, useSeeThrough } from '@/hooks/useColors';

export type { SurfaceMaterial };

const PRESSED_ON_ACCENT = 'rgba(0, 0, 0, 0.12)';

interface Paint {
  /** Solid/translucent fill, or the tint over a blur. */
  color: string;
  /** When set, blur Canopy's background under `color` with this tint. */
  blurTint: 'dark' | 'light' | 'default' | null;
  border: string;
  /** Extra layer shown while pressed (for fills that can't just swap color). */
  pressedOverlay?: string;
}

/**
 * Whether live blur runs here. Off-screen pages (and hidden veils) turn it
 * off: a blur view otherwise re-blurs the background on every frame whether
 * or not it's visible. The blur view stays mounted, so turning it back on is
 * instant. Default on (sheets, overlays, anything not on a page).
 */
export const BlurActiveContext = createContext(true);

const paintCache = new Map<string, Paint>();

/** Material → paint for a theme, style, accent and whether frosting is possible. Cached: every tile shares a few objects. */
function paintFor(
  material: SurfaceMaterial,
  pressed: boolean,
  theme: ThemeId,
  surfaceStyle: SurfaceStyle,
  accent: string,
  canFrost: boolean,
  seeThrough: boolean,
): Paint {
  const key = `${material}|${pressed ? 1 : 0}|${theme}|${surfaceStyle}|${accent}|${canFrost ? 1 : 0}|${seeThrough ? 1 : 0}`;
  const cached = paintCache.get(key);
  if (cached) return cached;
  const colors = paletteFor(theme, surfaceStyle, accent, seeThrough);
  let paint: Paint;
  switch (material) {
    case 'card': {
      const fill = CARD_FILLS[theme][surfaceStyle];
      const blur = fill.blurTint !== null && canFrost;
      // See-through: nothing to blur, so a firm tint keeps text on it readable.
      const seeThroughTint = seeThrough ? SEE_THROUGH_CARD[theme] : undefined;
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
      paint = { color: pressed ? colors.tilePressed : colors.tile, blurTint: null, border: colors.tileBorder };
      break;
    case 'sheet':
      paint = { color: colors.surface, blurTint: null, border: 'transparent' };
      break;
    case 'inset':
      paint = { color: pressed ? colors.tilePressed : colors.surfaceElevated, blurTint: null, border: 'transparent' };
      break;
    case 'accent':
      paint = {
        color: colors.accent,
        blurTint: null,
        border: 'transparent',
        pressedOverlay: pressed ? PRESSED_ON_ACCENT : undefined,
      };
      break;
  }
  paintCache.set(key, paint);
  return paint;
}

/** Resolves a material to paint for the current theme, tile style, blur setting and press state — one store subscription. */
function usePaint(material: SurfaceMaterial, pressed: boolean): Paint {
  // Frost only what's drawn on top — the background picture itself stays sharp.
  // Needs a Leaf-drawn background to blur (Android can't blur the system wallpaper).
  const hasBlurTarget = useBlurTarget() !== null;
  const seeThrough = useSeeThrough();
  return useUiStore((state) =>
    paintFor(material, pressed, state.theme, state.surfaceStyle, state.accent, state.blurEnabled && hasBlurTarget, seeThrough),
  );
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
  const blurTarget = useBlurTarget();
  const blurActive = useContext(BlurActiveContext);
  const shape = { borderRadius, overflow: 'hidden' as const };

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape]}>
      {paint.blurTint && blurTarget ? (
        <BlurView
          style={StyleSheet.absoluteFill}
          tint={paint.blurTint}
          intensity={60}
          // 'none' pauses it (off-screen / hidden) without unmounting.
          blurMethod={blurActive ? 'dimezisBlurViewSdk31Plus' : 'none'}
          blurTarget={blurTarget}
        />
      ) : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: color ?? paint.color }]} />
      {paint.pressedOverlay ? <View style={[StyleSheet.absoluteFill, { backgroundColor: paint.pressedOverlay }]} /> : null}
      {paint.border !== 'transparent' ? (
        <View style={[StyleSheet.absoluteFill, shape, styles.edge, { borderColor: paint.border }]} />
      ) : null}
    </View>
  );
}

interface SurfaceBaseProps {
  /** What it's made of — see SurfaceMaterial. Default `card`. */
  material?: SurfaceMaterial;
  /** Corner radius. Default 0 — shape is the caller's choice, like size and content. */
  radius?: number;
  /** Overrides the material's fill color (e.g. a custom tint). */
  color?: string;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * The one base surface everything is built on — cards, tiles, sheets, bars,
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
    <Pressable {...pressableProps} style={[{ borderRadius: radius }, styles.clip, style]}>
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
