import { Image } from 'expo-image';
import { createContext, useContext, useMemo } from 'react';
import { StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';

import { FIRST_BACKGROUND, presetPreview } from '@/consts/backgrounds';
import { THEME_SHOWS_WALLPAPER, type AccentTone, type ColorPalette, type SurfaceMaterial, type SurfaceStyle, type ThemeId } from '@/consts/colors';
import { FONT_WEIGHTS, type FontFamilyId, type FontWeights } from '@/consts/fonts';
import { useBackgroundUri } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import { paletteFor, useIsLightTheme, useYouSeed } from '@/hooks/useColors';
import { BlurOverlay, Drift, FROST_VEIL, paintFor } from '@/ui/Surface';

/** The size a small phone is laid out at; it's scaled down to fit (MiniPhone). */
export const PHONE = { width: 360, height: 780 } as const;

/** How a small phone looks: your own settings, with anything a demo wants to show laid over them. */
interface Choices {
  theme: ThemeId;
  surfaceStyle: SurfaceStyle;
  accent: string;
  accentTone: AccentTone;
  fontFamily: FontFamilyId;
  blurEnabled: boolean;
}

export interface Look extends Choices {
  colors: ColorPalette;
  fonts: FontWeights;
  /** The picture behind everything, or null on a theme without one. */
  picture: ImageSourcePropType | null;
  seed: string;
}

const LookContext = createContext<Look | null>(null);
export const LookProvider = LookContext.Provider;

export function useLook(): Look {
  const look = useContext(LookContext);
  if (!look) throw new Error('useLook is for the inside of a MiniPhone');
  return look;
}

/** Shown when Leaf draws no picture itself (See-through): the phone's own wallpaper can't be read. */
const STAND_IN = presetPreview(FIRST_BACKGROUND);

export function useYourLook(over?: Partial<Choices>): Look {
  const uri = useBackgroundUri();
  const you = useYouSeed();
  const theme = useUiStore((state) => state.theme);
  const surfaceStyle = useUiStore((state) => state.surfaceStyle);
  const accent = useUiStore((state) => state.accent);
  const accentTone = useUiStore((state) => state.accentTone);
  const fontFamily = useUiStore((state) => state.fontFamily);
  const blurEnabled = useUiStore((state) => state.blurEnabled);
  return useMemo(() => {
    const choices = { theme, surfaceStyle, accent, accentTone, fontFamily, blurEnabled, ...over };
    const seed = choices.theme === 'accent' ? choices.accentTone : you;
    return {
      ...choices,
      seed,
      colors: paletteFor(choices.theme, choices.surfaceStyle, choices.accent, false, seed),
      fonts: FONT_WEIGHTS[choices.fontFamily],
      picture: THEME_SHOWS_WALLPAPER[choices.theme] ? (uri ? { uri } : STAND_IN) : null,
    };
  }, [uri, you, theme, surfaceStyle, accent, accentTone, fontFamily, blurEnabled, over]);
}

/** The phone the recordings were made on (tools/demo-phone/pose.py). */
const DEMO_CHOICES: Choices = { theme: 'dark', surfaceStyle: 'glass', accent: '#8FD3FF', accentTone: 'dark', fontFamily: 'jost', blurEnabled: true };
const DEMO_PICTURE = require('../../assets/showcase/wall.jpg') as number;
/** The same phone as in the recordings, for what's drawn beside them: the tour is one phone from start to end, not yours halfway through. */
export const DEMO_LOOK: Look = {
  ...DEMO_CHOICES,
  seed: 'dark',
  colors: paletteFor(DEMO_CHOICES.theme, DEMO_CHOICES.surfaceStyle, DEMO_CHOICES.accent, false, 'dark'),
  fonts: FONT_WEIGHTS[DEMO_CHOICES.fontFamily],
  picture: DEMO_PICTURE,
};

/** Behind the hello and the tour: the demo phone's picture, blurred. Your own takes over once you're setting yours up. */
export function DemoBackdrop() {
  const theme = useUiStore((state) => state.theme);
  const light = useIsLightTheme();
  // A theme without a picture stays without one.
  if (!THEME_SHOWS_WALLPAPER[theme]) return <BlurOverlay />;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={DEMO_PICTURE} blurRadius={24} style={StyleSheet.absoluteFill} contentFit="cover" />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: light ? 'rgba(248, 248, 246, 0.62)' : 'rgba(10, 10, 10, 0.6)' }]} />
    </View>
  );
}

/** What's behind the pages of a small phone. */
export function Backdrop() {
  const { colors, picture } = useLook();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.backgroundSolid }]}>
      {picture ? <Image source={picture} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} /> : null}
      {picture ? <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} /> : null}
    </View>
  );
}

/**
 * A Surface for a small phone: the same paint, in the phone's own look. `x` and `y` say where it sits on the screen, so
 * that what shows through it, blurred, is what's behind it.
 */
export function Glass({
  material = 'card',
  radius = 0,
  x = 0,
  y = 0,
  color,
  style,
  children,
}: {
  material?: SurfaceMaterial;
  radius?: number;
  x?: number;
  y?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  const { theme, surfaceStyle, accent, blurEnabled, seed, colors, picture } = useLook();
  const paint = paintFor(material, false, theme, surfaceStyle, accent, blurEnabled && picture !== null, false, false, seed);
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
      <View style={StyleSheet.absoluteFill}>
        {paint.blurTint && picture ? (
          <>
            <Image source={picture} blurRadius={18} contentFit="cover" style={{ position: 'absolute', left: -x, top: -y, ...PHONE }} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: FROST_VEIL[paint.blurTint] }]} />
          </>
        ) : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: color ?? paint.color }]} />
        {paint.gradient && !color ? <Drift from={paint.gradient[0]} to={paint.gradient[1]} /> : null}
        <View style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: 1, borderColor: paint.border }]} />
      </View>
      {children}
    </View>
  );
}
