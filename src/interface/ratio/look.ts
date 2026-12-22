import {
  ACCENT_PRESETS,
  accentParts,
  BASE_PALETTE_BY_THEME,
  baseStyle,
  CARD_FILLS,
  colourfulParts,
  darken,
  DEFAULT_ACCENT,
  inkFor,
  isColourful,
  isLightTheme,
  pageBackground,
  SEE_THROUGH_CARD,
  SEE_THROUGH_GLASS_TILES,
  THEME_SHOWS_WALLPAPER,
  TILE_FILLS,
  youParts,
  type AccentTone,
  type RatioSurfaceStyle,
  type ThemeId,
} from '@/consts/colors';
import type { InterfaceLook } from '@/interface/types';

const PRESSED_ON_ACCENT = 'rgba(0, 0, 0, 0.12)';

/** The themes tinted from a colour (Material You, Accent) are worked out from it; the rest have tables. */
const seeded = (theme: ThemeId, accent: string, seed: string) =>
  theme === 'you' ? youParts(seed) : theme === 'accent' ? accentParts(accent, seed as AccentTone) : null;

/** Blloc Ratio: rounded tiles, heavy names, flat (Classic) or frosted (Glass) surfaces. Its colour tables are in consts/colors. */
export const ratioLook: InterfaceLook = {
  id: 'ratio',
  label: 'Ratio',
  description: 'Rounded, bold',
  defaults: { theme: 'dark', accent: DEFAULT_ACCENT, surfaceStyle: 'classic', fontFamily: 'jost', accentTone: 'dark' },

  surfaceStyleLabel: 'Surface style',
  surfaceStyles: [
    { value: 'classic', label: 'Classic', description: 'Solid' },
    { value: 'glass', label: 'Glass', description: 'Frosted' },
    { value: 'aurora', label: 'Aurora', description: 'Your accent, drifting between hues' },
    { value: 'pastel', label: 'Pastel', description: 'Soft tints of your accent' },
  ],
  accents: ACCENT_PRESETS,

  corner: (radius) => radius,
  weights: (weights) => weights,
  heading: () => ({}),
  toggle: 'switch',
  leafButton: 'ink',

  palette: ({ theme, surfaceStyle, accent, seeThrough, seed }) => {
    const parts = seeded(theme, accent, seed);
    const base = baseStyle(surfaceStyle);
    const colourful = isColourful(surfaceStyle) ? colourfulParts(surfaceStyle, accent, isLightTheme(theme, seed as AccentTone)).tile : undefined;
    const tinted = seeThrough && surfaceStyle === 'glass' ? (parts?.seeThroughTiles ?? SEE_THROUGH_GLASS_TILES[theme]) : undefined;
    return {
      ...(parts?.base ?? BASE_PALETTE_BY_THEME[theme]),
      ...(colourful ?? tinted ?? parts?.tiles[base] ?? TILE_FILLS[theme][base]),
      // Glass leaves the picture untouched, Classic tints it - as for Dark.
      background: theme === 'you' && surfaceStyle === 'glass' ? 'transparent' : (parts?.base.background ?? pageBackground(theme, surfaceStyle as RatioSurfaceStyle)),
      accent,
      // Sun is pure white: a light lime as text is hard to read there, so it's a little darker.
      accentText: theme === 'sun' ? darken(accent, 0.28) : theme === 'accent' && seed === 'light' ? darken(accent, 0.4) : accent,
      accentInk: inkFor(accent),
    };
  },

  paint: (material, colors, { theme, surfaceStyle, accent, seed, seeThrough, pressed, canFrost, onCard }) => {
    const base = baseStyle(surfaceStyle);
    // Aurora and Pastel: tinted from the accent, no blur (so they are also lighter to draw than Glass).
    const light = isLightTheme(theme, seed as AccentTone);
    const colourful = isColourful(surfaceStyle) ? colourfulParts(surfaceStyle, accent, light) : null;
    switch (material) {
      case 'card': {
        if (colourful) {
          const { fill, border, gradient } = colourful.card;
          const press = light ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.08)';
          return { color: fill, blurTint: null, border, gradient, pressedOverlay: pressed ? press : undefined };
        }
        const parts = seeded(theme, accent, seed);
        const fill = parts ? parts.card[base] : CARD_FILLS[theme][base];
        const blur = fill.blurTint !== null && canFrost;
        // See-through: nothing to blur, so a firm tint keeps text on it readable.
        const seeThroughTint = seeThrough ? (parts?.seeThroughCard ?? SEE_THROUGH_CARD[theme]) : undefined;
        return {
          color: blur ? fill.tint : (seeThroughTint ?? fill.fallback),
          blurTint: blur ? fill.blurTint : null,
          border: fill.border,
          pressedOverlay: pressed ? colors.glassHairline : undefined,
        };
      }
      case 'tile':
        // Never a live blur: grids put dozens of tiles on screen and each blur view
        // re-blurs the background every frame. Glass tiles are translucent instead.
        return { color: pressed ? colors.tilePressed : colors.tile, blurTint: null, border: colors.tileBorder, gradient: pressed ? undefined : colourful?.tileGradient };
      case 'sheet':
        return { color: colors.surface, blurTint: null, border: 'transparent' };
      case 'inset':
        // On a card's glass, made like the app drawer's tiles: translucent in Glass, flat in Classic - never a solid black slab.
        if (onCard) return { color: pressed ? colors.tilePressed : colors.tile, blurTint: null, border: colors.tileBorder };
        return { color: pressed ? colors.tilePressed : colors.surfaceElevated, blurTint: null, border: 'transparent' };
      case 'accent':
        return { color: colors.accentText, blurTint: null, border: 'transparent', pressedOverlay: pressed ? PRESSED_ON_ACCENT : undefined };
    }
  },

  showsPicture: (theme) => THEME_SHOWS_WALLPAPER[theme],
  // Light's pages show your picture, so status icons stay white there; only Sun is white.
  statusBar: (theme, _surfaceStyle, tone) => (theme === 'sun' || (theme === 'accent' && tone === 'light') ? 'dark' : 'light'),

  features: { frost: true, drawerPosition: true, pinnedTray: true, pinnedStrip: true, glow: true },
};
