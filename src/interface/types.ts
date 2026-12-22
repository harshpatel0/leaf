import type { ComponentType, ReactNode } from 'react';
import type { TextStyle } from 'react-native';

import type { AccentPreset, AccentTone, ColorPalette, SurfaceMaterial, SurfaceStyle, ThemeId } from '@/consts/colors';
import type { FontFamilyId, FontWeights } from '@/consts/fonts';
import type { DragItem } from '@/drag/dragStore';

/**
 * An interface style: a whole way for Leaf to look and lay itself out (Ratio, Metro). Not to be confused with
 * a theme (Light, Dark, Focus...), which every style has.
 *
 * It comes in two halves, kept apart so the base UI can use the first without importing the second:
 * - the look (`InterfaceLook`): plain data and functions - colours, corners, type. Listed in `looks.ts`.
 * - the parts (`InterfaceParts`): components - the home screen, the backdrop, its settings. Listed in `registry.tsx`.
 *
 * README.md in this folder has the steps for adding one.
 */
export type InterfaceId = 'ratio' | 'metro';

/** What each style remembers for itself, so switching away and back changes nothing. */
export interface SavedLook {
  theme: ThemeId;
  accent: string;
  surfaceStyle: SurfaceStyle;
  fontFamily: FontFamilyId;
  /** The Accent theme's tone. */
  accentTone: AccentTone;
}

export interface LookContext {
  theme: ThemeId;
  surfaceStyle: SurfaceStyle;
  accent: string;
  /** The background is the system wallpaper behind the window: Leaf has no picture of its own. */
  seeThrough: boolean;
  /** The theme's one extra input: Material You's seed colour, or the Accent theme's tone (dark / light). */
  seed: string;
}

export interface PaintContext extends LookContext {
  pressed: boolean;
  /** Leaf is drawing its picture behind everything and blur is on. */
  canFrost: boolean;
  /** On a Root card, where insets let the card show through. */
  onCard: boolean;
}

/** How a Surface is drawn. */
export interface Paint {
  /** Solid/translucent fill, or the tint over a blur or cutout. */
  color: string;
  /** When set, blur Leaf's background under `color` with this tint. */
  blurTint: 'dark' | 'light' | 'default' | null;
  /** A window onto the background picture (sharp), under `color`. */
  cutout?: boolean;
  border: string;
  /** Extra layer shown while pressed (for fills that can't just swap color). */
  pressedOverlay?: string;
  /** Two colours drifting from the top left to the bottom right, over `color`. */
  gradient?: [string, string];
}

export interface SurfaceStyleOption {
  value: SurfaceStyle;
  label: string;
  description: string;
}

export interface InterfaceLook {
  id: InterfaceId;
  label: string;
  description: string;
  /** What it starts with the first time it's chosen. */
  defaults: SavedLook;

  /** Its ways of drawing tiles and cards (Ratio: Classic / Glass; Metro: Wallpaper / Cutouts). */
  surfaceStyles: SurfaceStyleOption[];
  /** What Settings calls that choice. */
  surfaceStyleLabel: string;
  accents: AccentPreset[];

  /** Every corner radius in the app goes through this. */
  corner: (radius: number) => number;
  /** Which of a family's weights plays each role. */
  weights: (weights: FontWeights) => FontWeights;
  /** Extra styling for page, card and sheet titles. */
  heading: (weights: FontWeights) => TextStyle;
  toggle: 'switch' | 'square';
  leafButton: 'ink' | 'accent';

  palette: (ctx: LookContext) => ColorPalette;
  paint: (material: SurfaceMaterial, colors: ColorPalette, ctx: PaintContext) => Paint;
  /** Whether Leaf's background picture is drawn behind the pages. */
  showsPicture: (theme: ThemeId, surfaceStyle: SurfaceStyle) => boolean;
  statusBar: (theme: ThemeId, surfaceStyle: SurfaceStyle, tone: AccentTone) => 'light' | 'dark';

  /** Shared features this style uses. Settings hides the rows of the ones it doesn't. */
  features: {
    /** Surfaces can blur the background. */
    frost: boolean;
    /** Drawers can be placed top / middle / bottom, left / centre / right. */
    drawerPosition: boolean;
    /** Pinned tiles can be tucked below the screen. */
    pinnedTray: boolean;
    /** The pinned cards strip can stay on top of every page. */
    pinnedStrip: boolean;
    /** Pulled-down veils (At a Glance, Leaf Assistant) end in a soft glow. Without it: a plain accent line. */
    glow: boolean;
  };
}

export interface InterfaceParts {
  /** The home route: everything between the backdrop and the bottom bar. */
  Home: ComponentType;
  /** Draws the background picture, full screen (the theme's tint goes over it). */
  Backdrop: ComponentType<{ uri: string }>;
  /** Rows for Settings → Look, for options only this style has. */
  Settings?: ComponentType;
  /** In an app's long-press sheet: replaces Ratio's tile looks and Wide switch with this style's own, which it saves itself. */
  TileOptions?: ComponentType<{ tileKey: string }>;
  /** The tile under your finger while dragging. Default: Ratio's app tile. */
  renderDragTile?: (drag: DragItem) => ReactNode;
}
