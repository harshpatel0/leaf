import { DEFAULT_YOU_SEED, isLightTheme, type ColorPalette } from '@/consts/colors';
import { useBackgroundStore } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import { lookFor } from '@/interface/current';
import type { InterfaceId, LookContext } from '@/interface/types';

/**
 * Palettes are built once per interface style × theme × surface style × accent and
 * shared by every component, so a hundred tiles don't each keep their own copy - and
 * each caller holds one store subscription instead of several.
 */
const cache = new Map<string, ColorPalette>();

export function paletteFor(interfaceId: InterfaceId, ctx: LookContext): ColorPalette {
  const { theme, surfaceStyle, accent, seeThrough, seed } = ctx;
  const key = `${interfaceId}|${theme}|${surfaceStyle}|${accent}|${seeThrough ? 1 : 0}|${theme === 'you' || theme === 'accent' ? seed : ''}`;
  let palette = cache.get(key);
  if (!palette) {
    palette = lookFor(interfaceId).palette(ctx);
    cache.set(key, palette);
  }
  return palette;
}

/** The active palette: the interface style's colours for the theme, surface style and accent. */
export function useColors(): ColorPalette {
  const seeThrough = useSeeThrough();
  const seed = useThemeVariant();
  // Returns the cached object, so it only re-renders when the palette really changes.
  return useUiStore((state) =>
    paletteFor(state.interfaceId, { theme: state.theme, surfaceStyle: state.surfaceStyle, accent: state.accent, seeThrough, seed }),
  );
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
