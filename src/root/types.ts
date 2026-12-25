import type { ComponentType, ReactNode } from 'react';

import type { RootCard, WidgetType } from '@/data/rootStore';

export interface WidgetBodyProps {
  card: RootCard;
  expanded: boolean;
  /** Filling the screen - widgets can use the room (e.g. a taller chart). Always expanded. */
  fullscreen: boolean;
  /**
   * The card is half a Root row wide (the user chose Half; only widgets with `half` set can be). Lay out for about
   * 150-190 dp: one idea at a time, big numbers, controls as icons, no side-by-side columns.
   */
  narrow: boolean;
  /** The card's title + →/↓ toggle, built by the frame. The widget places it (usually top-left). */
  header: ReactNode;
  /** Merge into this card's data (also bumps its stamp). */
  update: (patch: Record<string, unknown>) => void;
  /** Collapse / expand the card - for widgets that draw their own title (Media). */
  toggleExpanded: () => void;
  /** Give the card the whole screen (News opens a story this way). A no-op when already full screen. */
  openFullscreen?: () => void;
  /** Open the card's settings. Missing where they can't be (full screen). */
  openSettings?: () => void;
}

export interface WidgetSettingsProps {
  card: RootCard;
  update: (patch: Record<string, unknown>) => void;
  /** Settings opened out to the whole screen - room for longer lists. */
  expanded: boolean;
  /** Closes them. Missing where they stand on their own (Settings → Manage cards). */
  onDone?: () => void;
}

export interface WidgetDefinition {
  type: WidgetType;
  /** Chip / picker name. */
  name: string;
  Icon: ComponentType<{ size: number; color: string }>;
  /** Card title - may depend on state (e.g. "Today"). */
  title: (card: RootCard) => string;
  Body: ComponentType<WidgetBodyProps>;
  /**
   * Widget-specific settings, shown inside the card itself when its cog is
   * tapped (below the settings every card has, like its position).
   */
  Settings?: ComponentType<WidgetSettingsProps>;
  /**
   * Has a designed half-width layout (reads `narrow`), so Half is offered in its settings. Leave it off until the
   * widget really has one: a squeezed full-width layout is not a half mode.
   */
  half?: boolean | ((card: RootCard) => boolean);
  /**
   * A picture the card can show behind its content when its picture-as-background setting is on
   * (data.backdrop). Drawn by CardFrame under a veil of the card's own colour, so the text keeps its theme colours.
   */
  Backdrop?: ComponentType<{ card: RootCard; /** Blur radius: sharp on a collapsed half card, blurred when it is expanded or full screen. */ blur?: number }>;
  /** One line for the slim pinned strip on Tiles. */
  summary: (card: RootCard) => string;
  /** Bold text shown before the summary when pinned (null: none). */
  summaryBold?: (card: RootCard) => string | null;
  /**
   * How it looks pinned to Tiles, when richer than the generic one-line summary
   * (a live timer with controls, a real Android widget).
   */
  Pinned?: ComponentType<{ card: RootCard; update: (patch: Record<string, unknown>) => void }>;
  /** The card's full screen was closed (e.g. News leaves the story it was showing). */
  /**
   * What to keep of this card's data when the card is deleted (notes, lists, what you've watched...); it
   * comes back if the card is added again. Return null to keep nothing. Anything that was running
   * (a timer, a stopwatch) must come back stopped. Default: all of it.
   */
  archive?: (data: Record<string, unknown>) => Record<string, unknown> | null;
  onFullscreenClose?: (card: RootCard, update: (patch: Record<string, unknown>) => void) => void;
  /** Clean-up when the card is deleted (e.g. release an Android widget id). */
  onRemove?: (card: RootCard) => void;
  /**
   * Asks a web source on a timer or when shown. These cards can be switched off without deleting them
   * (and are switched off when idle, if Settings says so): nothing of a switched-off card runs.
   */
  polls?: boolean;
  /** Hidden from the chip row and Add widget list (added some other way). */
  hiddenFromPicker?: boolean;
  /**
   * Full screen is the whole display, behind the status and navigation bars (a map): the frame draws no padding and no scroll, only the
   * close and action buttons on top, and the widget keeps its own content inside the safe area.
   */
  edgeToEdge?: boolean;
}
