# Leaf terminology

One name per thing, in UI copy, code comments, commits and chat. Agreed 2026-11-12.

## Pages (the pager, left to right)

| Term | What it is | Code |
|---|---|---|
| **Root** | Left page: the feed of cards | `PageId.Root`, `RootPage` |
| **Tiles** | Middle page, the default home: pinned tiles, drawers, the pinned strip, the At a Glance card | `PageId.Tiles`, `TilesPage` |
| **Drawer page** | Right page: every app, A to Z | `PageId.Drawer`, `DrawerPage` |

"Page" always means one of these three. Anything that slides over a page is a **screen**, **sheet** or **menu**.

## Always on screen

| Term | What it is | Code |
|---|---|---|
| **Search bar** | The bottom pill. Tap = search, hold = Leaf menu | `BottomBar`, `SearchOverlay` |
| **Leaf button** | The button at the right end of the search bar | `BottomBar` |
| **Leaf menu** | The list that opens when you hold the search bar | `BottomBar` |
| **Cards menu** | The menu on Root's left edge that jumps to a card | `RootJumpMenu` (UI: "flyout menu") |
| **Pinned strip** | Slim strips of pinned cards at the top | `PinnedStrip`, `StickyPinnedStrip` |

## Tiles and drawers

| Term | What it is |
|---|---|
| **Tile** | An app, shortcut or folder icon |
| **Pinned tile** | A tile kept on Tiles (the tray that tucks away) |
| **Folder** | A group of tiles that opens as a unit |
| **Drawer** | A named group of apps on Tiles (a category) that you open. It is NOT the Drawer page. Say "Drawer page" for the all-apps page |

## Cards

| Term | What it is | Code |
|---|---|---|
| **Card** | A widget on Root | `WidgetDefinition`, `CardFrame` |
| **Pinned card** | A Root card shown as a strip in the pinned strip | `pinnedStore` |
| **Expanded / collapsed** | A Root card open or folded to its title | `card.collapsed` |
| **Full screen card** | A Root card given the whole screen (a phone-sized pane in LeafDesk) | `CardFrame` fullscreen |
| **Remote card** | A Root card described by a server you've added | `RemoteWidget`, `src/external/` |
| **App card** | A Root card described by another app you trust | `RemoteWidget` (`appCardWidget`), `src/external/` |
| **Source** | Where external cards come from: a server or an app | `CardServer` |
| **External card** | A remote card or an app card | `isExternal` |
| **Page** | A screen inside an external card, opened by a tap, with Back. Not Root, Tiles or the Drawer page | `places.ts` |
| **Access key** | What a server gives a person to open its cards. Optional | `keys.ts`, `seal.ts` |
| **CardKit** | The version of the card format, apart from Leaf's own version | `CARDKIT` |
| **Card kit** | A file that helps you make cards, in Python, TypeScript or Kotlin | `tools/card-kits/` |
| **Live card** | The Root card for live notifications (downloads, timers, rides) | |

## At a Glance

| Term | What it is | Code |
|---|---|---|
| **At a Glance card** | The slim stack above the search bar on Tiles | `GlanceStrip` |
| **Glance item** | One thing in it (a message, code, parcel, game...) | `GlanceItem` |
| **Glance source** | A kind of item you can switch on or off ("What shows up") | `GLANCE_SOURCES` |
| **Pulled down** | At a Glance is one thing in two sizes: this is the full list you pull down to, or reach by holding the card. It is still just "At a Glance", never a separate screen | `MessagesPane` |
| **Opened out** | An At a Glance card tapped open (wider, with its contents) | `open` |

## Overlays

| Term | What it is |
|---|---|
| **Settings** | The Settings screen (`/settings`), made of **sections** (Home & Tiles, Look & feel...) holding **rows** |
| **Sheet** | A panel from the bottom: option pickers, Connections, Card data |
| **Leaf Assistant** | The ask-anything sheet. Rules plus a classifier, never generative |
| **Setup** | First-run onboarding (`/onboarding`); the **Tour** is the feature overview (`/tour`) |

## On a computer

| Term | What it is | Code |
|---|---|---|
| **LeafDesk** | Leaf on a computer. One word, both capitals | `desktop/` |
| **Leaf Installer** | The app that puts Leaf on a phone, and nothing else. There's one for computers and one for Android | `desktop/installer/`, `tools/android-installer/` |
| **Home** | LeafDesk's first page. Only there: on the phone it's Tiles | `Home` in `Main.tsx` |
| **Leaf Runtime** | Leaf’s own interface running apart from the phone, as in the tray window. The download of that name is a packaged one for card makers ([LEAF_RUNTIME.md](LEAF_RUNTIME.md)) | `desktop/ui/tray/launcher/`, `desktop/runtime/` |
| **Tray window** | What LeafDesk's icon by the clock opens | `TrayApp` |
| **Android app launcher** | The small Leaf with only your apps, from its own icon in the tray or taskbar | `AppsApp` |
| **Phone view** | The phone's own screen in a window | `ScreenApp` |
| **Desktop view** | A second screen on the phone that only the computer shows | `ScreenApp` |
| **WiFi Direct** | The connection that helps Bluetooth out. Written like that, and "WiFi" without a dash | `direct.rs` |

## Decisions

- "Conversations" is gone, and there is no separate "At a Glance screen": the card and the pulled-down list are both just At a Glance.
- "Cards menu" replaces "flyout menu" and "jump menu" in the UI (code names stay).
- "Drawer" is a group on Tiles; the all-apps page is always "Drawer page".
- "Live notifications" are the things; "Live card" is only the Root card.
