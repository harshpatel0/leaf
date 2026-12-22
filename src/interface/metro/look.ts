import {
  accentParts,
  darken,
  inkFor,
  isLightTheme,
  THEME_SHOWS_WALLPAPER,
  youParts,
  type AccentPreset,
  type AccentTone,
  type BasePalette,
  type SurfaceStyle,
  type ThemeId,
} from '@/consts/colors';
import type { InterfaceLook } from '@/interface/types';

/** Windows Phone's own accents. */
export const METRO_ACCENTS: AccentPreset[] = [
  { name: 'Cyan', value: '#1BA1E2' },
  { name: 'Cobalt', value: '#0050EF' },
  { name: 'Indigo', value: '#6A00FF' },
  { name: 'Violet', value: '#AA00FF' },
  { name: 'Magenta', value: '#D80073' },
  { name: 'Pink', value: '#F472D0' },
  { name: 'Crimson', value: '#A20025' },
  { name: 'Red', value: '#E51400' },
  { name: 'Orange', value: '#FA6800' },
  { name: 'Amber', value: '#F0A30A' },
  { name: 'Lime', value: '#A4C400' },
  { name: 'Green', value: '#60A917' },
  { name: 'Emerald', value: '#008A00' },
  { name: 'Teal', value: '#00ABA9' },
  { name: 'Steel', value: '#647687' },
];

/** Tiles are windows onto the picture, over a plain page. (Focus and Sun have no picture in any style.) */
export const isCutouts = (theme: ThemeId, style: SurfaceStyle) => style === 'cutouts' && THEME_SHOWS_WALLPAPER[theme];

const DARK: Omit<BasePalette, 'background'> = {
  backgroundSolid: '#000000',
  surface: '#1A1A1A',
  surfaceElevated: '#242424',
  border: 'rgba(255, 255, 255, 0.12)',
  borderStrong: 'rgba(255, 255, 255, 0.3)',
  text: '#FFFFFF',
  textMuted: 'rgba(255, 255, 255, 0.68)',
  textFaint: 'rgba(255, 255, 255, 0.48)',
  onPage: '#FFFFFF',
  onPageMuted: 'rgba(255, 255, 255, 0.72)',
  onPageFaint: 'rgba(255, 255, 255, 0.52)',
  onPageShadow: 'transparent',
  danger: '#FF5A47',
  overlayScrim: 'rgba(0, 0, 0, 0.6)',
  glassHairline: 'rgba(255, 255, 255, 0.1)',
};

const LIGHT: Omit<BasePalette, 'background'> = {
  backgroundSolid: '#FFFFFF',
  surface: '#F2F2F2',
  surfaceElevated: '#DDDDDD',
  border: 'rgba(0, 0, 0, 0.12)',
  borderStrong: 'rgba(0, 0, 0, 0.3)',
  text: '#000000',
  textMuted: 'rgba(0, 0, 0, 0.66)',
  textFaint: 'rgba(0, 0, 0, 0.5)',
  onPage: '#000000',
  onPageMuted: 'rgba(0, 0, 0, 0.66)',
  onPageFaint: 'rgba(0, 0, 0, 0.5)',
  onPageShadow: 'transparent',
  danger: '#C41200',
  overlayScrim: 'rgba(0, 0, 0, 0.35)',
  glassHairline: 'rgba(0, 0, 0, 0.08)',
};

/** The theme's page and text. Material You and Accent tint it from their colour; the rest are plain black or white. */
function baseFor(theme: ThemeId, accent: string, seed: string, light: boolean): Omit<BasePalette, 'background'> {
  if (theme === 'you') return { ...youParts(seed).base, onPageShadow: 'transparent' };
  if (theme === 'accent') return accentParts(accent, seed as AccentTone).base;
  return light ? LIGHT : DARK;
}

/** Text straight on your wallpaper is white with a shadow, whatever the theme. */
const ON_PICTURE = {
  onPage: '#FFFFFF',
  onPageMuted: 'rgba(255, 255, 255, 0.82)',
  onPageFaint: 'rgba(255, 255, 255, 0.64)',
  onPageShadow: 'rgba(0, 0, 0, 0.5)',
};

/** Windows Phone / Windows 8: square, flat, light type, tiles that carry the colour. */
export const metroLook: InterfaceLook = {
  id: 'metro',
  label: 'Metro',
  description: 'Square live tiles',
  defaults: { theme: 'dark', accent: '#1BA1E2', surfaceStyle: 'wallpaper', fontFamily: 'open-sans', accentTone: 'dark' },

  surfaceStyleLabel: 'Wallpaper',
  surfaceStyles: [
    { value: 'wallpaper', label: 'Behind the tiles', description: 'Fills the screen' },
    { value: 'cutouts', label: 'Cutouts', description: 'Shows through the tiles' },
  ],
  accents: METRO_ACCENTS,

  corner: () => 0,
  weights: (weights) => ({ ...weights, bold: weights.semibold, heavy: weights.light }),
  heading: (weights) => ({ fontFamily: weights.light, letterSpacing: -0.8, textTransform: 'lowercase' }),
  toggle: 'square',
  leafButton: 'accent',

  palette: ({ theme, surfaceStyle, accent, seed }) => {
    const light = isLightTheme(theme, seed as AccentTone);
    const base = baseFor(theme, accent, seed, light);
    const onPicture = THEME_SHOWS_WALLPAPER[theme] && !isCutouts(theme, surfaceStyle);
    return {
      ...base,
      ...(onPicture ? ON_PICTURE : null),
      background: onPicture ? (light ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.38)') : base.backgroundSolid,
      tile: light ? 'rgba(0, 0, 0, 0.09)' : 'rgba(255, 255, 255, 0.14)',
      tilePressed: light ? 'rgba(0, 0, 0, 0.2)' : 'rgba(255, 255, 255, 0.28)',
      tileBorder: 'transparent',
      tileBright: light ? '#FFFFFF' : 'rgba(255, 255, 255, 0.34)',
      accent,
      accentText: light ? darken(accent, 0.2) : accent,
      accentInk: inkFor(accent),
    };
  },

  paint: (material, colors, { theme, surfaceStyle, seed, seeThrough, pressed, onCard }) => {
    const light = isLightTheme(theme, seed as AccentTone);
    const pressedOverlay = pressed ? colors.tilePressed : undefined;
    switch (material) {
      case 'card':
        if (!THEME_SHOWS_WALLPAPER[theme] || (isCutouts(theme, surfaceStyle) && seeThrough)) {
          return { color: colors.surface, blurTint: null, border: 'transparent', pressedOverlay };
        }
        return {
          color: light ? 'rgba(255, 255, 255, 0.8)' : 'rgba(0, 0, 0, 0.6)',
          blurTint: null,
          cutout: isCutouts(theme, surfaceStyle),
          border: 'transparent',
          pressedOverlay,
        };
      case 'tile':
        return { color: pressed ? colors.tilePressed : colors.tile, blurTint: null, border: 'transparent' };
      case 'sheet':
        // Black (white in the light themes), like the page: the hairline is what sets it apart.
        return { color: colors.backgroundSolid, blurTint: null, border: colors.borderStrong };
      case 'inset':
        return { color: pressed ? colors.tilePressed : onCard ? colors.tile : colors.surfaceElevated, blurTint: null, border: 'transparent' };
      case 'accent':
        return { color: colors.accent, blurTint: null, border: 'transparent', pressedOverlay: pressed ? 'rgba(0, 0, 0, 0.18)' : undefined };
    }
  },

  showsPicture: (theme, surfaceStyle) => THEME_SHOWS_WALLPAPER[theme] && !isCutouts(theme, surfaceStyle),
  statusBar: (theme, surfaceStyle, tone) => (isLightTheme(theme, tone) && (theme !== 'light' || surfaceStyle === 'cutouts') ? 'dark' : 'light'),

  // Pinned things are tiles at the top of the page here, not a strip or a tray; nothing is blurred.
  features: { frost: false, drawerPosition: false, pinnedTray: false, pinnedStrip: false, glow: false },
};
