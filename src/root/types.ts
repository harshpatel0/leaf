import type { ComponentType, ReactNode } from 'react';

import type { RootCard, WidgetType } from '@/data/rootStore';

export interface WidgetBodyProps {
  card: RootCard;
  expanded: boolean;
  /** Filling the screen — widgets can use the room (e.g. a taller chart). Always expanded. */
  fullscreen: boolean;
  /** The card's title + →/↓ toggle, built by the frame. The widget places it (usually top-left). */
  header: ReactNode;
  /** Merge into this card's data (also bumps its stamp). */
  update: (patch: Record<string, unknown>) => void;
  /** Collapse / expand the card — for widgets that draw their own title (Media). */
  toggleExpanded: () => void;
  /** Give the card the whole screen (News opens a story this way). A no-op when already full screen. */
  openFullscreen?: () => void;
}

export interface WidgetSettingsProps {
  card: RootCard;
  update: (patch: Record<string, unknown>) => void;
  /** Settings opened out to the whole screen — room for longer lists. */
  expanded: boolean;
}

export interface WidgetDefinition {
  type: WidgetType;
  /** Chip / picker name. */
  name: string;
  Icon: ComponentType<{ size: number; color: string }>;
  /** Card title — may depend on state (e.g. "Today"). */
  title: (card: RootCard) => string;
  Body: ComponentType<WidgetBodyProps>;
  /**
   * Widget-specific settings, shown inside the card itself when its cog is
   * tapped (below the settings every card has, like its position).
   */
  Settings?: ComponentType<WidgetSettingsProps>;
  /** One line for the slim pinned strip on Tiles. */
  summary: (card: RootCard) => string;
  /**
   * How it looks pinned to Tiles, when richer than the generic one-line summary
   * (a live timer with controls, a real Android widget).
   */
  Pinned?: ComponentType<{ card: RootCard; update: (patch: Record<string, unknown>) => void }>;
  /** The card's full screen was closed (e.g. News leaves the story it was showing). */
  onFullscreenClose?: (card: RootCard, update: (patch: Record<string, unknown>) => void) => void;
  /** Clean-up when the card is deleted (e.g. release an Android widget id). */
  onRemove?: (card: RootCard) => void;
  /** Hidden from the chip row and Add widget list (added some other way). */
  hiddenFromPicker?: boolean;
}
