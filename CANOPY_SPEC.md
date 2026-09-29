# Canopy — spec

A Blloc Ratio–style Android launcher. Reference era: Ratio v2–v4 (flat → frosted).
Mark this up; it's the source of truth for what gets built.

## Pages (left → right)

| Root | **Tiles** (home) | Drawer |
|---|---|---|
| Widget feed + Live Notification card | Drawers of apps | Every app, A–Z |

Pressing Home always lands on Tiles.

## Look

- **Themes:**
  - Dark and Light tint the wallpaper.
  - Focus is pure black, with no wallpaper.
  - Sun is pure white, with no wallpaper.
- **Surface style** (setting):
  - **Classic** gives flat, opaque tiles (Ratio v2/v3).
  - **Glass** gives translucent, frosted tiles with a hairline edge (Ratio v4+).
- **Accent** (setting): defaults to Ratio lime `#E4FF3A`. Everything else is grayscale. The accent is used only for:
  - notifications
  - the selected item
  - Highlight/Marker tiles
  - the live "now" in charts
- **Surfaces:** every surface is built on one base `Surface` (`src/ui/Surface.tsx`), which paints a material behind its content and has no opinion on size or content. Theme, Classic/Glass and blur rules live only there.
  - `card`: widgets and the bar. Dark and Light blur Canopy's background under a black or white tint. Focus is solid black; Sun is solid off-white.
  - `tile`: follows Classic/Glass.
  - `sheet`, `inset`, `accent`.
- **Type:** Jost by default; Space Grotesk and Glacial Indifference are alternatives. Drawer names are heavy (800) and large.
- **Icons:** the app's own system icon, line art, or an icon pack. UI chrome uses Lucide and Phosphor.

## Persistent bottom bar

- A pill that fills ~90% of the width. It reads "Tap to search for apps" on Tiles and Drawer, "Tap to type a command" on Root, and "Search settings" in Settings.
- The **Leaf** button is a white circle at the pill's right end.
- **Hold Leaf** to open a menu that grows upward, right-aligned. Each item is a label plus a circle icon. Drag to choose an item; it turns accent-coloured. Release to run it, and the menu collapses.
  - Global items: theme switches and Settings.
  - Root adds: Add widget, Root settings.
  - Tiles adds: New drawer, Tiles settings.

## Tiles

- **Collapsed:** one row per drawer, sitting in the lower-middle of the screen. Each row shows a glyph, the name in heavy bold, and today's usage on the far right. A short accent **dash** after the name means an app in that drawer has a notification.
- **Tap a name** to expand the drawer inline (accordion). Its apps appear as a **5-column grid** of square tiles: icon, label, usage caption, and an accent dot for notifications.
- **Tile styles** are set per app:
  - Classic
  - Bright Highlight: a solid accent tile.
  - Marker: an accent topographic-line texture.
  - Wide (2 columns): adds shortcut chips such as "New tab" or a contact.
- **Swipe down** collapses all drawers and remembers which were open; swiping down again restores them. **Swipe down and hold** temporarily opens every drawer.
- **Pinned items** (`pinnedStore`, a union of kinds). Pinned widgets always sit at the top of Tiles; pinned apps sit at the bottom, just above the bar:
  - `app`: a single app, as a tile.
  - `card`: a Root card as a slim strip. Root registers the renderer (`components/pinned/registry`). The Live Notification card pins this way under `LIVE_CARD_ID`.
  - **Tuck pinned tiles away** (Settings → Tiles, off by default): pinned apps wait below the screen. A gentle swipe up from the bottom of Tiles brings them up while a blur rises and the rest of the page fades out; swiping down, tapping the blur or pressing back tucks them away.
- Every app lives in at most one drawer; apps not in any drawer are only in the Drawer page.
- **Editing:**
  - Long-press a drawer name to rename it, change its glyph, reorder, delete, or pick its apps.
  - The "+" tile at the end of an open drawer also picks apps.
  - Long-press an app for tile style, Wide, which drawer it's in, pin, hide, info and delete.

## Drawer (built)

- Alphabetical, with letter headers and 5 columns of tiles.
- An A–Z rail on the right edge; drag along it to jump.
- Skeleton tiles show on first-ever load. After that the list paints instantly from cache.
- Long-press an app to open its actions. This will become the app details page.

## App details (long-press)

- **Header:** name, version, and a Play Store QR code.
- **Storage/data:** a pill showing storage and data used.
- **Usage chart:** hourly bars with the current hour in accent, plus a Today / Last week toggle.
- **Actions:** Info, Delete, Icons, a tile-style preview (Classic/Highlight/Marker), and Auto.
- **Settings row:** Move · Color · Hide · Lock · Mute · Expand.
- **Close:** a "Close and save changes" button.

## Root

- **Cards:** each card has a big bold title with →/↓ to collapse or expand, and a small "hh:mm, n min ago" timestamp beneath it.
- **Card actions:** swipe left from a card's right edge to reveal a single column of icons, one per row: pin, full screen, settings (cog), delete.
- **Card settings** open inside the card itself: position, plus the widget's own settings.
- **Full screen:** any widget can go full screen.
- **Chip row:** a row of widget chips above the bar adds cards quickly.
- **Our widgets (preferred):**
  - Notes, which can also pin to the lock screen
  - Calendar
  - RSS news
  - Flights: Track (in the air now) or Check in (waits at the gate, watched app-wide every 2 min by default, and switches to tracking with a notification on take-off). Expanded and on screen, it polls every 15 s by default (10 s–1 min in the card's settings, backing off quietly if the service asks) over a faint Esri shaded-relief terrain map, which can be turned off in the card's settings. Collapsed, it polls once a minute and draws no map.
  - Media player
  - Quick Google
  - Quick YouTube
  - Todo
  - Weather, with an interactive temperature curve: drag to scrub, today/tomorrow, and a week toggle
- **Android widgets:** hosted inside the same card frame.
- **Live Notification card:** appears automatically when an app posts an ongoing or live notification. Its layout is chosen from what the app posts, never from which app it is:
  - Media style → player
  - progress → progress bar
  - Android 16 live-update extras → segmented progress
- **Pinning:** whether the Live Notification card stays pinned is a setting, not something you trigger yourself.

## Performance rules

- Nothing async blocks first render. Fonts are embedded at build time, and stores hydrate synchronously from MMKV.
- The native splash holds until the first frame has laid out.
- App icons are rendered natively to PNG files once, and JS only ever sees `file://` URIs. The app list re-syncs in the background and on install or uninstall events.
- Grids use FlashList. Badge and usage data come from shared stores that publish only when something changes.

## Build order

1. ✅ Speed and loading: native app list plus icon cache, splash, embedded fonts, wallpaper window, accent and surface tokens, Drawer page.
2. ✅ Bottom bar and Leaf rebuild.
3. ✅ Tiles rebuild: 5-column tiles, heavy names, dash badges, tile styles, pinned items. ✅ Settings in bottom sheets, multiple icon packs.
4. App details page.
5. ✅ Root card framework and widgets: Weather, Notes, To do, Google, YouTube, Media, Calendar, News (RSS/Atom), Flight (adsb.lol), Timer, Stopwatch, Converter (units + ECB currency), Calculator, World time. ✅ Android widget hosting (pick, bind, configure, drag-to-resize; pinned at minimum height, full width). Card settings open out to full screen (⤢) for long lists like World time cities, calendars and news feeds. Chip rows scroll only when they overflow, and then win over card and page swipes. ⚠ Native widget hosting and calendar are written but not yet compiled or tested on device.
6. ✅ Live Notification card (multiple items, "App: message", segmented/progress/timers, actions, auto-pin, hide per app); media only via the Media widget.
7. ✅ Shortcuts: long-press sheet lists every shortcut under the tile settings; wide tiles show the top two; search includes shortcuts.
8. ✅ Drawer position (3×3), drag tiles to rearrange / move between drawers / remove, hidden-apps picker.
