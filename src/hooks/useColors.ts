import {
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
  const key = `${theme}|${surfaceStyle}|${accent}|${seeThrough ? 1 : 0}|${theme === 'you' ? seed : ''}`;
  let palette = cache.get(key);
  if (!palette) {
    const tinted = seeThrough && surfaceStyle === 'glass' ? SEE_THROUGH_GLASS_TILES[theme] : undefined;
    const you = theme === 'you' ? youParts(seed) : null;
    palette = {
      ...(you?.base ?? BASE_PALETTE_BY_THEME[theme]),
      ...(tinted ?? you?.tiles ?? TILE_FILLS[theme][surfaceStyle]),
      background: you?.base.background ?? pageBackground(theme, surfaceStyle),
      accent,
      // Sun is pure white: a light lime as text is hard to read there, so it's a little darker.
      accentText: theme === 'sun' ? darken(accent, 0.28) : accent,
      accentInk: inkFor(accent),
    };
    cache.set(key, palette);
  }
  return palette;
}

/** The active palette: theme base + user accent + Classic/Glass tile fills. */
export function useColors(): ColorPalette {
  const seeThrough = useSeeThrough();
  const seed = useYouSeed();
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
