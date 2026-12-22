import { getSystemColors } from '@/native/apps';

export interface ColorPalette {
  /** Page background. Translucent in Light/Dark so the system wallpaper shows through. */
  background: string;
  /** Opaque stand-in for `background` where something must fully cover (sheets, splash). */
  backgroundSolid: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;

  /** App tile / widget card fill for the active surface style (Classic or Glass). */
  tile: string;
  tilePressed: string;
  /** Glass gets a hairline highlight edge; Classic has none. */
  tileBorder: string;
  /** A "Highlight" tile: noticeably brighter than a normal tile. */
  tileBright: string;

  /** Text on a surface (tile, card, sheet, bar). */
  text: string;
  textMuted: string;
  textFaint: string;

  /**
   * Text drawn straight onto the page, over the background picture - drawer
   * names, letters, stamps. White (with a soft shadow) in Light and Dark,
   * because the page shows your photo, not a light fill; plain ink in Focus/Sun.
   */
  onPage: string;
  onPageMuted: string;
  onPageFaint: string;
  /** textShadowColor for on-page text; transparent where there's no picture. */
  onPageShadow: string;

  /** User-chosen accent (Ratio lime by default). */
  accent: string;
  /** The accent as text: the same as `accent`, a little darker in Sun mode so it reads on white. */
  accentText: string;
  /** Text/icon color that reads on top of `accent`. */
  accentInk: string;
  danger: string;

  overlayScrim: string;
  glassHairline: string;
}

/** A theme's palette minus the user-driven bits (accent, surface style). */
export type BasePalette = Omit<ColorPalette, 'accent' | 'accentText' | 'accentInk' | 'tile' | 'tilePressed' | 'tileBorder' | 'tileBright'>;

/** The two looks every theme defines by hand. */
export type BaseStyle = 'classic' | 'glass';

/** Aurora and Pastel are coloured from the accent instead (see colourfulParts); the rest of the theme is Classic's. */
export type RatioSurfaceStyle = BaseStyle | 'aurora' | 'pastel';
export type MetroSurfaceStyle = 'wallpaper' | 'cutouts';
/** How tiles and cards are drawn: each interface style offers its own (see `surfaceStyles` in its look). */
export type SurfaceStyle = RatioSurfaceStyle | MetroSurfaceStyle;

/** The hand-made style a surface style is built on (Aurora and Pastel start from Classic). */
export const baseStyle = (style: SurfaceStyle): BaseStyle => (style === 'glass' ? 'glass' : 'classic');

export const isColourful = (style: SurfaceStyle): style is 'aurora' | 'pastel' => style === 'aurora' || style === 'pastel';

interface TileFills {
  tile: string;
  tilePressed: string;
  tileBorder: string;
  tileBright: string;
}

const DARK_BASE: BasePalette = {
  background: 'rgba(0, 0, 0, 0.62)',
  backgroundSolid: '#0A0A0A',
  surface: '#161616',
  surfaceElevated: '#1F1F1F',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',

  text: '#F5F5F5',
  textMuted: 'rgba(255, 255, 255, 0.74)',
  textFaint: 'rgba(255, 255, 255, 0.55)',

  onPage: '#FFFFFF',
  onPageMuted: 'rgba(255, 255, 255, 0.78)',
  onPageFaint: 'rgba(255, 255, 255, 0.58)',
  onPageShadow: 'rgba(0, 0, 0, 0.45)',

  danger: '#FF4D4D',

  overlayScrim: 'rgba(0, 0, 0, 0.5)',
  glassHairline: 'rgba(255, 255, 255, 0.06)',
};

const LIGHT_BASE: BasePalette = {
  // Classic's lighter tint - kept subtle so white on-page text still reads.
  background: 'rgba(255, 255, 255, 0.22)',
  backgroundSolid: '#F4F4F2',
  surface: '#FFFFFF',
  surfaceElevated: '#EAEAE7',
  border: 'rgba(0, 0, 0, 0.08)',
  borderStrong: 'rgba(0, 0, 0, 0.16)',

  text: '#141414',
  textMuted: 'rgba(0, 0, 0, 0.6)',
  textFaint: 'rgba(0, 0, 0, 0.38)',

  onPage: '#FFFFFF',
  onPageMuted: 'rgba(255, 255, 255, 0.78)',
  onPageFaint: 'rgba(255, 255, 255, 0.58)',
  onPageShadow: 'rgba(0, 0, 0, 0.45)',

  danger: '#D23B3B',

  overlayScrim: 'rgba(0, 0, 0, 0.25)',
  glassHairline: 'rgba(0, 0, 0, 0.05)',
};

/** Pure black - no wallpaper, no elevation contrast; everything reads as one void. */
const FOCUS_BASE: BasePalette = {
  background: '#000000',
  backgroundSolid: '#000000',
  surface: '#000000',
  surfaceElevated: '#0D0D0D',
  border: 'rgba(255, 255, 255, 0.06)',
  borderStrong: 'rgba(255, 255, 255, 0.12)',

  text: '#E8E8E8',
  textMuted: 'rgba(255, 255, 255, 0.45)',
  textFaint: 'rgba(255, 255, 255, 0.22)',

  onPage: '#E8E8E8',
  onPageMuted: 'rgba(255, 255, 255, 0.45)',
  onPageFaint: 'rgba(255, 255, 255, 0.22)',
  onPageShadow: 'transparent',

  danger: '#FF4D4D',

  overlayScrim: 'rgba(0, 0, 0, 0.6)',
  glassHairline: 'rgba(255, 255, 255, 0.04)',
};

/** Pure white - the light counterpart to Focus. */
const SUN_BASE: BasePalette = {
  background: '#FFFFFF',
  backgroundSolid: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceElevated: '#F2F2F2',
  border: 'rgba(0, 0, 0, 0.06)',
  borderStrong: 'rgba(0, 0, 0, 0.12)',

  text: '#0A0A0A',
  textMuted: 'rgba(0, 0, 0, 0.5)',
  textFaint: 'rgba(0, 0, 0, 0.28)',

  onPage: '#0A0A0A',
  onPageMuted: 'rgba(0, 0, 0, 0.5)',
  onPageFaint: 'rgba(0, 0, 0, 0.28)',
  onPageShadow: 'transparent',

  danger: '#D23B3B',

  overlayScrim: 'rgba(0, 0, 0, 0.15)',
  glassHairline: 'rgba(0, 0, 0, 0.03)',
};

/**
 * Material You: a dark theme tinted from one seed colour - the dominant colour
 * of Leaf's own background picture (see backgroundStore), else the system's
 * wallpaper accent (Android 12+), else violet.
 */
/** The system's Material You tones (empty before Android 12 / older builds). */
export const SYSTEM_COLORS = getSystemColors() ?? {};

export const DEFAULT_YOU_SEED = SYSTEM_COLORS.accent1_600 ?? '#6750A4';

function toHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

interface YouParts {
  base: BasePalette;
  tiles: Record<BaseStyle, TileFills>;
  card: Record<BaseStyle, CardFill>;
  /** Cards and Glass tiles over the bare system wallpaper (nothing to blur): a firm tint. */
  seeThroughCard: string;
  seeThroughTiles: TileFills;
}

const youCache = new Map<string, YouParts>();

/** `#rrggbb` as an rgba() with this alpha. */
function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/**
 * Tones of the seed's hue, Material-style, laid over the background picture like Dark does:
 * a tinted page, frosted cards, tonal tiles.
 */
export function youParts(seed: string): YouParts {
  let parts = youCache.get(seed);
  if (parts) return parts;
  const [h, sat] = toHsl(seed);
  const tone = (chroma: number, l: number) => fromHsl(h, Math.min(sat, 0.9) * chroma, l);
  const bg = tone(0.35, 0.08);
  const surface = tone(0.4, 0.12);
  const elevated = tone(0.4, 0.17);
  const tile = tone(0.5, 0.16);
  const tileHi = tone(0.45, 0.42);
  parts = {
    base: {
      background: alpha(bg, 0.62),
      backgroundSolid: bg,
      surface,
      surfaceElevated: elevated,
      border: 'rgba(255, 255, 255, 0.08)',
      borderStrong: 'rgba(255, 255, 255, 0.16)',
      text: tone(0.15, 0.92),
      textMuted: 'rgba(255, 255, 255, 0.68)',
      textFaint: 'rgba(255, 255, 255, 0.45)',
      // Drawn on the picture, so white with a soft shadow like Dark.
      onPage: '#FFFFFF',
      onPageMuted: 'rgba(255, 255, 255, 0.78)',
      onPageFaint: 'rgba(255, 255, 255, 0.58)',
      onPageShadow: 'rgba(0, 0, 0, 0.45)',
      danger: '#F2B8B5',
      overlayScrim: 'rgba(0, 0, 0, 0.55)',
      glassHairline: 'rgba(255, 255, 255, 0.06)',
    },
    tiles: {
      classic: { tile, tilePressed: tone(0.5, 0.22), tileBorder: 'transparent', tileBright: tileHi },
      glass: { tile: alpha(tile, 0.55), tilePressed: alpha(tone(0.5, 0.22), 0.7), tileBorder: 'rgba(255, 255, 255, 0.10)', tileBright: alpha(tileHi, 0.8) },
    },
    card: {
      classic: { blurTint: 'dark', tint: alpha(surface, 0.4), fallback: alpha(surface, 0.55), border: 'rgba(255, 255, 255, 0.07)' },
      glass: { blurTint: 'default', tint: alpha(surface, 0.2), fallback: alpha(surface, 0.4), border: 'rgba(255, 255, 255, 0.12)' },
    },
    seeThroughCard: alpha(surface, 0.7),
    seeThroughTiles: { tile: alpha(tile, 0.7), tilePressed: alpha(tone(0.5, 0.22), 0.8), tileBorder: 'rgba(255, 255, 255, 0.10)', tileBright: alpha(tileHi, 0.8) },
  };
  youCache.set(seed, parts);
  return parts;
}

/**
 * The Accent theme: the user's accent colour, darkened (treated as a dark theme) or lightened
 * (treated as a light one). Solid, no wallpaper.
 */
export type AccentTone = 'dark' | 'light';

const PLACEHOLDER_ACCENT = '#E4FF3A';
const accentCache = new Map<string, YouParts>();

export function accentParts(accent: string, tone: AccentTone): YouParts {
  const key = `${accent}|${tone}`;
  let parts = accentCache.get(key);
  if (parts) return parts;
  const light = tone === 'light';
  const [h, sat] = toHsl(accent);
  const t = (chroma: number, l: number) => fromHsl(h, Math.min(sat, 0.9) * chroma, l);
  const bg = light ? t(0.5, 0.93) : t(0.35, 0.08);
  const surface = light ? t(0.4, 0.97) : t(0.4, 0.12);
  const tile = light ? t(0.5, 0.88) : t(0.5, 0.16);
  const text = light ? t(0.4, 0.1) : t(0.15, 0.92);
  const ink = light ? '0, 0, 0' : '255, 255, 255';
  const muted = `rgba(${ink}, ${light ? 0.6 : 0.68})`;
  const faint = `rgba(${ink}, ${light ? 0.38 : 0.45})`;
  const tiles: TileFills = {
    tile,
    tilePressed: light ? t(0.5, 0.82) : t(0.5, 0.22),
    tileBorder: 'transparent',
    tileBright: light ? t(0.4, 0.98) : t(0.45, 0.42),
  };
  const card: CardFill = { blurTint: null, tint: surface, fallback: surface, border: 'transparent' };
  parts = {
    base: {
      background: bg,
      backgroundSolid: bg,
      surface,
      surfaceElevated: light ? t(0.45, 0.89) : t(0.4, 0.17),
      border: `rgba(${ink}, 0.08)`,
      borderStrong: `rgba(${ink}, 0.16)`,
      text,
      textMuted: muted,
      textFaint: faint,
      onPage: text,
      onPageMuted: muted,
      onPageFaint: faint,
      onPageShadow: 'transparent',
      danger: light ? '#D23B3B' : '#F2B8B5',
      overlayScrim: light ? 'rgba(0, 0, 0, 0.25)' : 'rgba(0, 0, 0, 0.55)',
      glassHairline: `rgba(${ink}, 0.05)`,
    },
    tiles: { classic: tiles, glass: tiles },
    card: { classic: card, glass: card },
    seeThroughCard: surface,
    seeThroughTiles: tiles,
  };
  accentCache.set(key, parts);
  return parts;
}

/** What Aurora and Pastel paint: tiles and cards tinted from the accent, deep on dark themes and soft on light ones. */
export interface ColourfulParts {
  tile: TileFills;
  /** Aurora: a gradient laid over the solid fill (top left to bottom right). */
  tileGradient?: [string, string];
  card: { fill: string; gradient?: [string, string]; border: string };
}

const colourfulCache = new Map<string, ColourfulParts>();

/**
 * Pastel is one soft tint of the accent; Aurora is the same tint drifting into a neighbouring hue. Lightness is set by the theme
 * (so the theme's own text colours always read on it); the hue comes from the accent, so changing the accent recolours everything.
 */
export function colourfulParts(style: 'aurora' | 'pastel', accent: string, light: boolean): ColourfulParts {
  const key = `${style}|${accent}|${light ? 1 : 0}`;
  let parts = colourfulCache.get(key);
  if (parts) return parts;
  const [h, sat] = toHsl(accent);
  const s = Math.min(sat, 0.9);
  const at = (hue: number, chroma: number, l: number) => fromHsl((hue + 360) % 360, s * chroma, l);
  const drift = style === 'aurora' ? 48 : 0;
  const tileA = light ? at(h, 0.8, 0.88) : at(h, 0.55, 0.2);
  const tileB = light ? at(h + drift, 0.8, 0.82) : at(h + drift, 0.6, 0.14);
  const cardA = light ? at(h, 0.7, 0.93) : at(h, 0.5, 0.14);
  const cardB = light ? at(h + drift, 0.7, 0.9) : at(h + drift, 0.55, 0.1);
  const hairline = light ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.12)';
  parts = {
    tile: {
      tile: tileA,
      tilePressed: light ? at(h, 0.85, 0.8) : at(h, 0.6, 0.28),
      tileBorder: hairline,
      tileBright: light ? at(h, 0.6, 0.97) : at(h, 0.5, 0.4),
    },
    tileGradient: style === 'aurora' ? [tileA, tileB] : undefined,
    card: { fill: cardA, gradient: style === 'aurora' ? [cardA, cardB] : undefined, border: hairline },
  };
  colourfulCache.set(key, parts);
  return parts;
}

/** Light themes: Light, Sun, and the Accent theme when lightened. */
export function isLightTheme(theme: ThemeId, tone: AccentTone): boolean {
  return theme === 'light' || theme === 'sun' || (theme === 'accent' && tone === 'light');
}

export type ThemeId = 'light' | 'dark' | 'focus' | 'sun' | 'you' | 'accent';

export const THEME_ORDER: ThemeId[] = ['light', 'dark', 'focus', 'sun', 'you', 'accent'];

export const THEME_LABEL: Record<ThemeId, string> = {
  light: 'Light',
  dark: 'Dark',
  focus: 'Focus',
  sun: 'Sun',
  accent: 'Accent',
  you: 'Material You',
};

export const BASE_PALETTE_BY_THEME: Record<ThemeId, BasePalette> = {
  dark: DARK_BASE,
  light: LIGHT_BASE,
  focus: FOCUS_BASE,
  sun: SUN_BASE,
  accent: accentParts(PLACEHOLDER_ACCENT, 'dark').base,
  you: youParts(DEFAULT_YOU_SEED).base,
};

/** Whether the theme shows the system wallpaper behind Canopy. */
export const THEME_SHOWS_WALLPAPER: Record<ThemeId, boolean> = {
  dark: true,
  light: true,
  focus: false,
  sun: false,
  accent: false,
  you: true,
};

/**
 * Classic = Ratio v2/v3's flat opaque tiles. Glass = v4+'s frosted look: a
 * translucent fill plus a hairline highlight, reading as glass over the wallpaper.
 */
export const TILE_FILLS: Record<ThemeId, Record<BaseStyle, TileFills>> = {
  dark: {
    classic: { tile: '#1C1C1C', tilePressed: '#2A2A2A', tileBorder: 'transparent', tileBright: '#4A4A4A' },
    glass: {
      tile: 'rgba(255, 255, 255, 0.09)',
      tilePressed: 'rgba(255, 255, 255, 0.16)',
      tileBorder: 'rgba(255, 255, 255, 0.10)',
      tileBright: 'rgba(255, 255, 255, 0.30)',
    },
  },
  light: {
    classic: { tile: '#FFFFFF', tilePressed: '#EDEDEA', tileBorder: 'transparent', tileBright: '#FFFFFF' },
    glass: {
      tile: 'rgba(255, 255, 255, 0.55)',
      tilePressed: 'rgba(255, 255, 255, 0.75)',
      tileBorder: 'rgba(255, 255, 255, 0.7)',
      tileBright: 'rgba(255, 255, 255, 0.92)',
    },
  },
  focus: {
    classic: { tile: '#111111', tilePressed: '#1C1C1C', tileBorder: 'transparent', tileBright: '#3A3A3A' },
    glass: {
      tile: 'rgba(255, 255, 255, 0.06)',
      tilePressed: 'rgba(255, 255, 255, 0.12)',
      tileBorder: 'rgba(255, 255, 255, 0.08)',
      tileBright: 'rgba(255, 255, 255, 0.24)',
    },
  },
  you: youParts(DEFAULT_YOU_SEED).tiles,
  accent: accentParts(PLACEHOLDER_ACCENT, 'dark').tiles,
  sun: {
    classic: { tile: '#F1F1F1', tilePressed: '#E4E4E4', tileBorder: 'transparent', tileBright: '#FFFFFF' },
    glass: {
      tile: 'rgba(0, 0, 0, 0.04)',
      tilePressed: 'rgba(0, 0, 0, 0.08)',
      tileBorder: 'rgba(0, 0, 0, 0.06)',
      tileBright: 'rgba(255, 255, 255, 1)',
    },
  },
};

/**
 * What the base `Surface` paints, by material (as Ratio draws them; each interface style has its own `paint`):
 * - `card`: Root widgets, pinned strips, the bottom bar. Follows the theme - 
 *   Dark/Light blur Canopy's background under a black/white tint; Focus is fully
 *   black, Sun fully off-white.
 * - `tile`: app tiles. Follows the Classic/Glass setting - Classic is flat and
 *   solid, Glass translucent. Never live-blurred (too many on screen).
 * - `sheet`: bottom sheets and modals. Opaque.
 * - `inset`: fields, buttons and rows sitting on another surface.
 * - `accent`: filled with the accent (Highlight tiles, selected controls).
 */
export type SurfaceMaterial = 'card' | 'tile' | 'sheet' | 'inset' | 'accent';

export interface CardFill {
  /** Frost tint (see Surface) when there's a picture to frost; null = never frosted. */
  blurTint: 'dark' | 'light' | 'default' | null;
  /** Tint laid over the blur. */
  tint: string;
  /** The whole fill when not blurring (blur off, or nothing to blur - e.g. the system wallpaper). */
  fallback: string;
  border: string;
}

const FOCUS_CARD: CardFill = { blurTint: null, tint: '#000000', fallback: '#000000', border: 'rgba(255, 255, 255, 0.10)' };
const SUN_CARD: CardFill = { blurTint: null, tint: '#F4F4F2', fallback: '#F4F4F2', border: 'transparent' };

/**
 * Card fills by theme and surface style. Classic tints firmly (black / white);
 * Glass (Ratio 4) is just the blur with a faint tint and a light edge - and in
 * Glass the page itself has no tint over the picture (see `pageBackground`).
 */
export const CARD_FILLS: Record<ThemeId, Record<BaseStyle, CardFill>> = {
  dark: {
    classic: { blurTint: 'dark', tint: 'rgba(0, 0, 0, 0.35)', fallback: 'rgba(0, 0, 0, 0.45)', border: 'rgba(255, 255, 255, 0.07)' },
    glass: { blurTint: 'default', tint: 'rgba(0, 0, 0, 0.14)', fallback: 'rgba(0, 0, 0, 0.3)', border: 'rgba(255, 255, 255, 0.12)' },
  },
  light: {
    classic: { blurTint: 'light', tint: 'rgba(255, 255, 255, 0.45)', fallback: 'rgba(255, 255, 255, 0.62)', border: 'rgba(255, 255, 255, 0.55)' },
    glass: { blurTint: 'default', tint: 'rgba(255, 255, 255, 0.18)', fallback: 'rgba(255, 255, 255, 0.4)', border: 'rgba(255, 255, 255, 0.5)' },
  },
  focus: { classic: FOCUS_CARD, glass: FOCUS_CARD },
  you: youParts(DEFAULT_YOU_SEED).card,
  accent: accentParts(PLACEHOLDER_ACCENT, 'dark').card,
  sun: { classic: SUN_CARD, glass: SUN_CARD },
};

/**
 * See-through background (the system wallpaper behind Leaf): nothing Leaf can
 * blur, so glass would be clear glass over any picture and text on it can
 * vanish. There, cards and Glass tiles get a firm tint instead.
 */
export const SEE_THROUGH_CARD: Partial<Record<ThemeId, string>> = {
  dark: 'rgba(10, 10, 10, 0.58)',
  light: 'rgba(250, 250, 248, 0.74)',
};

export const SEE_THROUGH_GLASS_TILES: Partial<Record<ThemeId, TileFills>> = {
  dark: {
    tile: 'rgba(12, 12, 12, 0.48)',
    tilePressed: 'rgba(40, 40, 40, 0.6)',
    tileBorder: 'rgba(255, 255, 255, 0.10)',
    tileBright: 'rgba(255, 255, 255, 0.30)',
  },
  light: {
    tile: 'rgba(255, 255, 255, 0.72)',
    tilePressed: 'rgba(255, 255, 255, 0.86)',
    tileBorder: 'rgba(255, 255, 255, 0.7)',
    tileBright: 'rgba(255, 255, 255, 0.92)',
  },
};

/** The page's tint over the background picture: Classic tints it, Glass leaves the picture untouched. */
export function pageBackground(theme: ThemeId, style: RatioSurfaceStyle): string {
  if (THEME_SHOWS_WALLPAPER[theme] && style === 'glass') return 'transparent';
  return BASE_PALETTE_BY_THEME[theme].background;
}

/** Ratio's signature lime. */
export const DEFAULT_ACCENT = '#E4FF3A';

export interface AccentPreset {
  name: string;
  value: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { name: 'Lime', value: DEFAULT_ACCENT },
  { name: 'Amber', value: '#FFB930' },
  { name: 'Coral', value: '#FF6B5A' },
  { name: 'Rose', value: '#FF7EB6' },
  { name: 'Lilac', value: '#B79CFF' },
  { name: 'Sky', value: '#5EC8FF' },
  { name: 'Mint', value: '#5CF2B0' },
  { name: 'White', value: '#F5F5F5' },
  // Same as the system's accent (Android 12+); read at start, so re-pick it after a wallpaper change.
  ...(SYSTEM_COLORS.accent1_200 ? [{ name: 'System', value: SYSTEM_COLORS.accent1_200 }] : []),
];

/** `hex` mixed toward black by `amount` (0-1). */
export function darken(hex: string, amount: number): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!match) return hex;
  const n = parseInt(match[1], 16);
  const channel = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount)).toString(16).padStart(2, '0');
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

/** WCAG relative luminance, 0 (black) to 1 (white); null if `hex` isn't a six-digit colour. */
export function luminance(hex: string): number | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!match) return null;
  const n = parseInt(match[1], 16);
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** Black or white, whichever reads better on `hex`. */
export function inkFor(hex: string): string {
  return (luminance(hex) ?? 1) > 0.4 ? '#0A0A0A' : '#FFFFFF';
}
