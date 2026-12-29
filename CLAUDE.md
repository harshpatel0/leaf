# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

**`docs/README.md` lists the docs and says which to read before changing what.**

**Private notes:** if `../private/README.md` exists (a folder beside this checkout, not in git), read it first. It covers the maintainer's own machine, builds and preferences. Nothing from it belongs in this repo: no addresses, paths, device names or keys, in files or in commit messages. If it isn't there, carry on without it.

Use the names in `docs/TERMINOLOGY.md` for screens and surfaces (Root, Tiles, Drawer page, At a Glance card vs screen, etc.).

## What this is

Canopy ("Leaf" in the UI) is an Android-only home-screen launcher, modelled on Blloc Ratio. Expo SDK 57, React Native 0.86, Expo Router, reanimated 4, zustand + MMKV. Its pages are Root, Tiles and Drawer, and it has 15 native modules.

## Commands

The project uses bun (`bun.lock`). The tests are for external cards (`tools/card-tests/`), for what LeafDesk is sent (`tools/desk-tests/`), for releases and links (`tools/release/`), and in Rust for LeafDesk (`desktop/`).

```bash
bun run typecheck      # tsc --noEmit
bun run lint           # expo lint (React Compiler rules: no Date.now()/random in render or useMemo; use useState(() => ...) or useNow())
bun run test           # external cards: the format, Leaf's half, the kits and the docs' samples (tools/card-tests/README.md); what LeafDesk is sent (tools/desk-tests); releases and links
bun site/build.ts      # the website, into site/dist (--serve shows it)
```

Run typecheck and lint before declaring work done, and the tests too after changing `src/external/`, a card kit, an example or the docs about cards. Skipped tests mean Python packages or the Android tools weren't found; the README says how to set them up.

**Builds:** `README.md` says how. Only build when asked.

**Releases:** add an entry to `CHANGELOG` in `src/consts/changelog.ts` (newest first; kinds new/improved/fixed/removed; one entry reads as one release, compared with the last one people had, so rewrite the lines of a version that isn't out yet and leave out bugs only it had) before bumping `version` in both `app.json` and `package.json`. LeafDesk has its own version and list (`desktop/ui/changelog.ts`). They're released separately: a `v*` tag builds a draft of Leaf on GitHub, and `leafdesk-v*` one of LeafDesk, unless the `v*` tag is in `TOGETHER` (`tools/release/release.ts`), which builds both. `docs/RELEASING.md`.

Python tooling (`tools/assistant-model/`) runs in a gitignored `.venv`, not the global Python.

## Architecture

**Entry and startup.** `src/app/_layout.tsx` is the whole shell. At module load it adopts old card keys and prunes saved cards of removed types, then mounts the sync starters (`startInstalledAppsSync`, `startUsageSync`, `startLiveSync`, ...) and the global overlays (bottom bar, sheets, drag layer, assistant). Nothing async gates first render: fonts are embedded at build time and every store hydrates synchronously from MMKV (`src/data/storage.ts`).

**Pager (`src/components/Pager.tsx`).** Three pages (`src/consts/pages.ts`: Root, Tiles = default, Drawer), all mounted at once in one wide row moved by a reanimated shared value, so drag-and-drop can hit-test across pages. The page lives in three places in `uiStore`, which mean different things: `currentPage` (changes the moment a swipe is released; the pager follows it), `nearPage` (flips at the halfway point; search and the bottom bar follow it), `settledPage` (set when the spring finishes; page-bound work such as polling should gate on this). Anything can move the pager by calling `setCurrentPage`. `currentPage` is not persisted: the launcher always reopens on Tiles.

**State.** Zustand stores in `src/data/`, persisted to MMKV: `uiStore` (settings and page state), `tilesStore`/`pinnedStore` (tiles, drawers, pins), `rootStore` (Root cards), `connectionsStore` (API keys shared across cards), plus installed apps, usage, icon packs, backgrounds. `src/data/backup.ts` handles backup and restore.

**Surfaces.** All theming and blur is in `src/ui/Surface.tsx` (materials `card|inset|accent|tile|sheet`; themes Dark/Light show the app's own blurred wallpaper, Focus/Sun are solid). Do not style backgrounds ad hoc.

**Root cards (widgets).** A card is a `WidgetDefinition` (`src/root/types.ts`) registered in `src/root/registry.ts`, with its type id in the `WidgetType` union in `src/data/rootStore.ts`. `CardFrame.tsx` provides title, actions, expand/collapse, full screen and generic settings. Big cards keep helpers in `src/root/widgets/<name>/`. Each card should also have a parser in the Leaf command line (`src/root/commands.ts`; order of `PARSERS` matters, first match wins). Removing a card means deleting its type and files; `pruneRemovedCards.ts` cleans saved data on next start. Only fetch or animate while visible: `useAppActive() && settledPage === PageId.Root` (or fullscreen).

**Leaf Assistant (`src/assistant/`).** Rules plus a tiny embedding classifier (`tools/assistant-model/` trains it, output `leaf-embed.bin`). It answers, navigates and runs actions; it is never generative. When retraining, add a `topic_dictionary` class.

**TransTrack (`src/transtrack/`).** The TransTrack app (`com.harshpatel.transtrack`, its own repo) works out trains and buses and shares them through a read-only feed; Leaf only shows them. `feed.ts` is the contract between the two (JSON shapes; change it on both sides), `ask.ts` reads it, `store.ts` keeps your journeys while something shows them, `lookups.ts` answers the assistant. Leaf Assistant's transport questions go to it too. Leaf has no transport code of its own. A ride ("I'm on") gets its own card on Root by itself (`src/root/live/RideCards.tsx`) and the same card in At a Glance; Leaf asks TransTrack to act through `src/transtrack/act.ts` and never changes anything itself. All its settings are links into TransTrack.

**Remote cards (`src/external/`).** Read `docs/EXTERNAL_CARDS_CODE.md` before changing any of this: how it works, what must stay true, and how to add a part. Cards a server describes in XML (`docs/EXTERNAL_CARDS.md`), off until switched on under Advanced. Each card has its own addresses under the server's: `/{kind}`, `/{kind}/ataglance` (`glance.ts`), `/{kind}/assistant` (`assistant.ts`) and `/{kind}/data` (what it keeps, for Settings → Card data: `ExternalData.tsx`), `/{kind}/options` (choices for a setting: `SettingFields.tsx`), plus `/{kind}/page` and `/{kind}/more` (`answers.ts`; which page you're on is `places.ts`, and only Leaf knows it). `CARDKIT` in `format.ts` is the format's own version: raise it, and the kits' and docs', when adding something a card could need. A card for a newer one is off until the user says otherwise. Everything a server sends goes through `format.ts` (parser and limits) and every request through `ask.ts`; keep it that way. Access keys encrypt both ways (`seal.ts`; the bytes are in the reference, and the kits have the other half) and are only kept in `keys.ts`: never log one, save one elsewhere or send one. `tools/remote-cards/server.ts` is an example server.

**Card packs** (`src/external/packs.ts`, `modules/cardpacks-module`). The same cards from a file on the phone, XML or a zip, answered from its files and, if you allow it, its JavaScript in a sandbox. `docs/CARD_PACKS.md`. What a pack may do is checked in `packFormat.ts`; keep it there.

**App cards.** The same cards from other apps on the phone (`src/external/apps.ts`, `modules/appcards-module`), each app off until it's trusted. An app is a `CardServer` with `app` set and an `app://` address, so everything after `ask.ts` treats both alike. `tools/app-cards/` is an example app. `docs/MAKING_CARDS.md` is the guide for people making cards: keep it right when the format changes, along with the kits in `tools/card-kits/` (`python/` is the `leafcards` package) and `src/external/iconList.ts`. `tools/card-kits/README.md` covers the kits, the example servers and trying them on a phone. `bun tools/check-cards.ts <address or file>` says what Leaf would ignore in a card.

**Updates (`src/updates/` with `SelfUpdate.kt`, and `desktop/updates` for LeafDesk and Leaf Installer).** Each reads a small file on the latest GitHub release, which is always a Leaf. Leaf only brings one up in At a Glance, never by opening anything. File names there never change, as the apps and the website link to them (`src/consts/links.ts`, `tools/release/release.ts`).

**Website (`site/`).** Plain pages on GitHub Pages, made by `site/build.ts`. The Linux repos are there too. `site/README.md`.

**Native.** Own Expo modules in `modules/*-module/` (Kotlin), each mapped in `tsconfig.json` paths and wrapped for JS in `src/native/*`. Adding or changing native code needs a new build (no Expo Go). `plugins/withLauncherWindow.js` is the config plugin for launcher window behaviour. `android/` is generated by prebuild; never hand-edit it.

**First run, tour and demos (`src/showcase/`).** The tour, and the small phone that acts out settings. `docs/SHOWCASE.md`. Anything by someone else that's bundled or shown goes in `src/consts/credits.ts`, and in `THIRD_PARTY.md` if it's in the repo.

**LeafDesk (`desktop/`, and `src/desk/` on the phone).** Leaf on a computer: Tauri (Rust in `desktop/core`, `desktop/src-tauri`, `desktop/mirror`, `desktop/media`, `desktop/notices`) around a react-native-web window (`desktop/ui`) that runs Leaf's own cards and surfaces from `src/`. Each side is a small core plus features that don't know of each other, and the messages between are in `src/desk/format.ts`. Read `docs/LEAFDESK_NOTES.md`, then the part of `docs/LEAFDESK_PROTOCOL.md` you need. It's in the same repo so both come from one commit. `bun run typecheck` doesn't cover it.

**Leaf Installer (`desktop/installer/`).** A separate app that downloads the newest Leaf and installs it over adb. `docs/LEAF_INSTALLER.md`. The one for Android (`tools/android-installer/`) has Leaf's package name and key, and Leaf installs over it: one Java file, built without Gradle.

**Leaf Runtime (`desktop/runtime/`).** Where card makers try their cards: a Tauri window around the website's Leaf (`site/leaf/`) with their server, card pack or XML on it. A pack's code runs in QuickJS in Rust, never in the window. `docs/LEAF_RUNTIME.md`.

**Other conventions.** Path alias `@/` maps to `src/`. External services stay polite: no redundant requests (public transport is TransTrack's to ask about, never Leaf's). UI copy is plain, friendly, Australian spelling.
