import {
  accentParts,
  baseStyle,
  colourfulParts,
  isColourful,
  isLightTheme,
  type AccentTone,
  BASE_PALETTE_BY_THEME,
  DEFAULT_YOU_SEED,
  youParts,
  darken,
  inkFor,
  pageBackground,
  SEE_THROUGH_GLASS_TILES,
  TILE_FILLS,
  type ColorPalette,
  type SurfaceStyle,
  type ThemeId,
} from '@/consts/colors';
import { useBackgroundStore } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';

/**
 * Palettes are built once per theme × surface style × accent and shared by
 * every component, so a hundred tiles don't each keep their own copy - and
 * each caller holds one store subscription instead of three.
 */
const cache = new Map<string, ColorPalette>();

/**
 * `seeThrough`: the background is the system wallpaper itself (nothing to
 * blur), so Glass tiles get a firm tint to keep their text readable.
 */
export function paletteFor(theme: ThemeId, surfaceStyle: SurfaceStyle, accent: string, seeThrough = false, seed = DEFAULT_YOU_SEED): ColorPalette {
  // `seed` is the theme's extra input: the Material You seed colour, or the Accent theme's dark/light tone.
  const key = `${theme}|${surfaceStyle}|${accent}|${seeThrough ? 1 : 0}|${theme === 'you' || theme === 'accent' ? seed : ''}`;
  let palette = cache.get(key);
  if (!palette) {
    const you = theme === 'you' ? youParts(seed) : theme === 'accent' ? accentParts(accent, seed as AccentTone) : null;
    const base = baseStyle(surfaceStyle);
    const colourful = isColourful(surfaceStyle) ? colourfulParts(surfaceStyle, accent, isLightTheme(theme, seed as AccentTone)).tile : undefined;
    const tinted = seeThrough && surfaceStyle === 'glass' ? (you?.seeThroughTiles ?? SEE_THROUGH_GLASS_TILES[theme]) : undefined;
    palette = {
      ...(you?.base ?? BASE_PALETTE_BY_THEME[theme]),
      ...(colourful ?? tinted ?? you?.tiles[base] ?? TILE_FILLS[theme][base]),
      // Glass leaves the picture untouched, Classic tints it - as for Dark.
      background: theme === 'you' && surfaceStyle === 'glass' ? 'transparent' : (you?.base.background ?? pageBackground(theme, surfaceStyle)),
      accent,
      // Sun is pure white: a light lime as text is hard to read there, so it's a little darker.
      accentText: theme === 'sun' ? darken(accent, 0.28) : theme === 'accent' && seed === 'light' ? darken(accent, 0.4) : accent,
      accentInk: inkFor(accent),
    };
    cache.set(key, palette);
  }
  return palette;
}

/** The active palette: theme base + user accent + Classic/Glass tile fills. */
export function useColors(): ColorPalette {
  const seeThrough = useSeeThrough();
  const seed = useThemeVariant();
  // Returns the cached object, so it only re-renders when the palette really changes.
  return useUiStore((state) => paletteFor(state.theme, state.surfaceStyle, state.accent, seeThrough, seed));
}

/** The background is See-through: the system wallpaper shows behind Leaf, unblurrable. */
export function useSeeThrough(): boolean {
  return useBackgroundStore((state) => state.source === 'none');
}

/** The Material You seed colour: from Leaf's background picture, else the system accent. */
export function useYouSeed(): string {
  return useBackgroundStore((state) => state.seed) ?? DEFAULT_YOU_SEED;
}

/** The Material You seed, or (Accent theme) its dark/light tone: the one extra input a themed palette needs. */
export function useThemeVariant(): string {
  const tone = useUiStore((state) => (state.theme === 'accent' ? state.accentTone : null));
  const seed = useYouSeed();
  return tone ?? seed;
}

/** Light, Sun, or the lightened Accent theme. */
export function useIsLightTheme(): boolean {
  return useUiStore((state) => isLightTheme(state.theme, state.accentTone));
}
