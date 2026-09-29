import { BASE_PALETTE_BY_THEME, inkFor, pageBackground, TILE_FILLS, type ColorPalette, type SurfaceStyle, type ThemeId } from '@/consts/colors';
import { useUiStore } from '@/data/uiStore';

/**
 * Palettes are built once per theme × surface style × accent and shared by
 * every component, so a hundred tiles don't each keep their own copy — and
 * each caller holds one store subscription instead of three.
 */
const cache = new Map<string, ColorPalette>();

export function paletteFor(theme: ThemeId, surfaceStyle: SurfaceStyle, accent: string): ColorPalette {
  const key = `${theme}|${surfaceStyle}|${accent}`;
  let palette = cache.get(key);
  if (!palette) {
    palette = {
      ...BASE_PALETTE_BY_THEME[theme],
      ...TILE_FILLS[theme][surfaceStyle],
      background: pageBackground(theme, surfaceStyle),
      accent,
      accentInk: inkFor(accent),
    };
    cache.set(key, palette);
  }
  return palette;
}

/** The active palette: theme base + user accent + Classic/Glass tile fills. */
export function useColors(): ColorPalette {
  // Returns the cached object, so it only re-renders when the palette really changes.
  return useUiStore((state) => paletteFor(state.theme, state.surfaceStyle, state.accent));
}
