import { inkFor, THEME_SHOWS_WALLPAPER } from '@/consts/colors';
import { useBackgroundUri } from '@/data/backgroundStore';
import type { TileStyle } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';
import { useIsLightTheme } from '@/hooks/useColors';
import { useIconColour } from '@/interface/metro/iconColour';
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

/** `quiet`: one plain fill whatever the tile colours are, for At a Glance and pinned cards, to set them apart from the apps. */
export type MetroTileStyle = TileStyle | 'quiet';

/** "Mixed" colours for tiles with no icon to go by (cards): Windows 8's start screen. All carry white text. */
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
  inkMuted: ink === '#FFFFFF' ? 'rgba(255, 255, 255, 0.9)' : 'rgba(0, 0, 0, 0.75)',
});

/**
 * A tile's fill. Its tile style means the same as in Ratio: Marker is solid accent, Highlight stands out
 * (white on dark, black on light), Classic is the page's usual tile - coloured, or a cutout. With Mixed
 * colours a tile takes its icon's (`iconUri`), and Highlight is that colour, solid.
 */
export function useTilePaint(key: string, style: MetroTileStyle, iconUri: string | null = null): TilePaint {
  const theme = useUiStore((state) => state.theme);
  const surfaceStyle = useUiStore((state) => state.surfaceStyle);
  const accent = useUiStore((state) => state.accent);
  const colours = useMetroStore((state) => state.tileColours);
  const opacity = useMetroStore((state) => state.tileOpacity);
  const hasPicture = useBackgroundUri() !== null;
  const light = useIsLightTheme();
  const cutouts = hasPicture && isCutouts(theme, surfaceStyle);
  const mixed = colours === 'mixed' && !cutouts;
  const iconColour = useIconColour(mixed && style !== 'marker' && style !== 'quiet' ? iconUri : null);

  if (style === 'marker') return paint(accent, inkFor(accent));
  if (style === 'highlight' && !mixed) return light ? paint('#1A1A1A', '#FFFFFF') : paint('#FFFFFF', '#0A0A0A');
  // Just enough shade for white text to read on any picture.
  if (cutouts) return paint('rgba(0, 0, 0, 0.3)', '#FFFFFF', true);
  if (style === 'quiet') {
    const seeThrough = THEME_SHOWS_WALLPAPER[theme] && !isCutouts(theme, surfaceStyle);
    return light ? paint(seeThrough ? 'rgba(255, 255, 255, 0.86)' : '#F2F2F2', '#0A0A0A') : paint(seeThrough ? 'rgba(0, 0, 0, 0.6)' : '#1F1F1F', '#FFFFFF');
  }
  const base = mixed ? iconColour ?? MIXED[hash(key) % MIXED.length] : accent;
  const overWallpaper = style !== 'highlight' && THEME_SHOWS_WALLPAPER[theme] && !isCutouts(theme, surfaceStyle);
  return paint(overWallpaper ? withAlpha(base, opacity) : base, inkFor(base));
}
