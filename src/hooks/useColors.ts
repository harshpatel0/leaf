import { useMemo } from 'react';

import { BASE_PALETTE_BY_THEME, inkFor, pageBackground, TILE_FILLS, type ColorPalette } from '@/consts/colors';
import { useUiStore } from '@/data/uiStore';

/** The active palette: theme base + user accent + Classic/Glass tile fills. */
export function useColors(): ColorPalette {
  const theme = useUiStore((state) => state.theme);
  const accent = useUiStore((state) => state.accent);
  const surfaceStyle = useUiStore((state) => state.surfaceStyle);

  return useMemo(
    () => ({
      ...BASE_PALETTE_BY_THEME[theme],
      ...TILE_FILLS[theme][surfaceStyle],
      background: pageBackground(theme, surfaceStyle),
      accent,
      accentInk: inkFor(accent),
    }),
    [theme, accent, surfaceStyle],
  );
}
