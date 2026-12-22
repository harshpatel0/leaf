import { inkFor, THEME_SHOWS_WALLPAPER } from '@/consts/colors';
import { useBackgroundUri } from '@/data/backgroundStore';
import type { TileStyle } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';
import { useIsLightTheme } from '@/hooks/useColors';
import { isCutouts } from '@/interface/metro/look';
import { useMetroStore } from '@/interface/metro/store';
import { hash } from '@/interface/metro/tileFeed';

export interface TilePaint {
  /** A window onto the wallpaper, under `color`. */
  cutout: boolean;
  color: string;
  ink: string;
  /** Second-string text on the tile. */
  inkMuted: string;
}

/** "Mixed" tile colours: Windows 8's start screen. All carry white text. */
const MIXED = ['#0050EF', '#6A00FF', '#D80073', '#A20025', '#C75300', '#008A00', '#00807E', '#647687', '#825A2C', '#76608A', '#2D7D9A', '#4D7A10'];

function withAlpha(hex: string, alpha: number): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!match || alpha >= 1) return hex;
  const n = parseInt(match[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const paint = (color: string, ink: string, cutout = false): TilePaint => ({
  cutout,
  color,
  ink,
  inkMuted: ink === '#FFFFFF' ? 'rgba(255, 255, 255, 0.8)' : 'rgba(0, 0, 0, 0.7)',
});

/**
 * A tile's fill. Its tile style means the same as in Ratio: Marker is solid accent, Highlight stands out
 * (white on dark, black on light), Classic is the page's usual tile - coloured, or a cutout.
 */
export function useTilePaint(key: string, style: TileStyle): TilePaint {
  const theme = useUiStore((state) => state.theme);
  const surfaceStyle = useUiStore((state) => state.surfaceStyle);
  const accent = useUiStore((state) => state.accent);
  const colours = useMetroStore((state) => state.tileColours);
  const opacity = useMetroStore((state) => state.tileOpacity);
  const hasPicture = useBackgroundUri() !== null;
  const light = useIsLightTheme();

  if (style === 'marker') return paint(accent, inkFor(accent));
  if (style === 'highlight') return light ? paint('#1A1A1A', '#FFFFFF') : paint('#FFFFFF', '#0A0A0A');
  // Just enough shade for white text to read on any picture.
  if (hasPicture && isCutouts(theme, surfaceStyle)) return paint('rgba(0, 0, 0, 0.3)', '#FFFFFF', true);
  const base = colours === 'mixed' ? MIXED[hash(key) % MIXED.length] : accent;
  const overWallpaper = THEME_SHOWS_WALLPAPER[theme] && !isCutouts(theme, surfaceStyle);
  return paint(overWallpaper ? withAlpha(base, opacity) : base, inkFor(base));
}
