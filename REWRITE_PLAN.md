# Canopy — Architecture Rewrite Handoff

> This file is a self-contained handoff for a fresh Claude Code session (or any engineer) to execute the rewrite described below with no prior conversation context. Read this whole file before touching code.

## What Canopy Is

Canopy is a working Android home-screen **launcher app** built with:
- Expo Router (~SDK 57), React Native 0.86, React 19
- react-native-reanimated 4 + react-native-gesture-handler (pager, drag-and-drop)
- zustand (state) + react-native-mmkv (storage) + @react-native-async-storage/async-storage (storage, inconsistently)
- @gorhom/bottom-sheet, expo-blur, expo-glass-effect (glass/blur UI)
- 3 custom Kotlin Expo native modules under `modules/`: `iconpack-module`, `lineart-module`, `shortcuts-module`

It has a 3-page horizontal pager: **Root** (blank placeholder page), **Tiles** (pinned apps/folders, default landing page), **Stem** (full app drawer, grid or list view). It supports pinning apps into folders via drag-and-drop, multi-source search (apps, shortcuts, web), and pluggable app-icon rendering (system icon / line-art-generated icon / icon-pack icon).

**IMPORTANT project rule (from `AGENTS.md`, checked into repo root and referenced by `CLAUDE.md`):** Expo has changed significantly. Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code. Do not rely on older Expo/React Native knowledge — verify APIs against v57 docs first.

## Goal of This Rewrite

**This is a full rewrite driven by code-quality/architecture concerns — NOT a visual redesign and NOT a new-features project.** The existing look (dark glass/blur aesthetic, Jost typography), UX, and the 3-page pager paradigm must come through unchanged. What needs to change is the code underneath: a lot of near-identical logic was implemented independently 2–4 times across the codebase instead of being shared, and the project structure is inconsistent.

### Explicitly out of scope (do not change)
- Visual design tokens (`src/consts/colors.ts` palette, spacing/radius conventions, Jost font family/assets).
- The 3-page pager paradigm and its spring-physics feel.
- Kotlin internals of the 3 native modules (appfilter.xml parsing, Sobel edge detection, `LauncherApps` calls) — only their JS/TS wrapper layer changes.
- New features. Notably: shortcut icons are currently unimplemented (native module always returns `null` for shortcut icons) — that stays a known gap, not something to fix here.

## Engineering Principles (binding — apply to every file you touch)

This codebase was vibecoded: features were added by writing whatever got the screen working, then moving on, without stepping back to ask "does this already exist" or "where should this actually live." The findings below are all downstream of that habit. The rewrite must be **self-maintainable by anyone** — a future Claude session with zero memory of this conversation, or the human maintainer months from now — which means the code has to explain its own structure. Concretely, for every phase of this rewrite:

1. **One concern, one folder, one owner.** Before creating a file, ask "what folder already owns this kind of thing?" — `native/` owns native-module calls, `data/` owns persisted state, `ui/` owns generic presentational/interaction primitives, `hooks/` owns cross-cutting stateful logic, `components/` owns feature-specific composition. If the answer is unclear, that's a signal the concern needs its own subfolder, not that it's fine to drop it wherever's convenient. Never let a screen file (`app/**`) reach past its own composition and directly call a native module, touch MMKV, or duplicate business logic — it should only compose hooks/components.
2. **Search before writing.** Before implementing anything — a row layout, a blur surface, a drag gesture, a persistence pattern — grep for an existing implementation first. The #1 root cause of every problem found in this audit was writing a new version of something that already existed elsewhere instead of reusing or extending it. If two pieces of code do the same thing, factor out the shared part immediately; don't let a second copy survive past the commit that introduced it.
3. **Atomic, single-purpose functions.** Each function/hook should do one identifiable thing and be nameable without "and" (`useDraggable`, not `useDragAndAlsoHandleModalDismissAndSyncPager`). Large multi-responsibility files (the old `Search.tsx` is the canonical bad example: bar UI + dropdown + keyboard tracking + back-button handling + orchestration all in one file) must be split along those responsibility lines as part of porting them, not ported wholesale.
4. **DRY, but only for real duplication.** Two genuinely identical or near-identical pieces of logic (the same filter predicate, the same gesture pattern, the same row layout) must be unified into one shared implementation. Don't force-abstract things that only coincidentally look similar today but represent different concerns — that produces the opposite failure (a wrong abstraction that's harder to change than two copies would have been). Judgment call: if you're duplicating more than ~5 lines of non-trivial logic, or the exact same bug would need fixing in two places, extract it.
5. **No hidden coupling / no magic values.** Anything one file depends on from another (a page index, a storage key, a native module name, a composite ID format) must be an explicit named export from a single source-of-truth module (e.g. `consts/pages.ts`'s `PageId` enum), never a bare literal duplicated at each use site. If reordering, renaming, or removing something in file A could silently break file B with no compiler error, that's a defect to fix before moving on, not something to note and defer.
6. **No dead code, ever.** Delete unused files, unused exports, and stale comments as soon as they're identified (e.g. the byte-for-byte duplicate `src/settings/tiles.ts`) — don't let them linger "just in case." A self-maintainable codebase has no ambiguous leftovers for a future reader to puzzle over.
7. **Types are documentation.** Every store, native-module wrapper, and shared hook should have a real TypeScript interface at its boundary (props, return values, persisted shape) — no `any`, no re-declaring the same shape under two different names in two files (the `AppShortcut`/`Shortcut` duplication is the example to never repeat).
8. **Comment the why, not the what** — and only when something is genuinely non-obvious (a native platform quirk, a workaround for a specific bug, a timing constraint). Don't leave dev-diary comments like `// Added prop` in committed code.
9. **Every new abstraction earns its place.** Don't build a generic system for a problem you have once — e.g. don't over-engineer `useDraggable` with options nothing in the app needs yet. Build it to fit the 2–3 real call sites identified in this plan (TileGrid, DraggableAppGridIcon, possibly Leaf), not a hypothetical fourth.
10. **Keep it runnable.** Never leave the tree in a state where `npx expo run:android` doesn't work at the end of a work session — this is what makes the phased migration (below) safe for a solo maintainer to pick up and put down.

## Anti-Patterns Checklist — Do Not Reintroduce

Concrete rewrite-time checks, each tied to a mistake actually found in the current codebase (detailed in the next section):

- [ ] Never call `requireNativeModule` outside `src/native/**`. If you find yourself typing it in a hook, a search handler, or a component — stop, go check whether `src/native/<module>/index.ts` already exports what you need, and add to it if not.
- [ ] Never hand-roll a second cache, load/save pair, or typed interface for something another file already owns (this is exactly how the app ended up with two independent shortcut caches that could disagree).
- [ ] Never add a new persistence mechanism. MMKV via `src/data/storage.ts` only — no reaching for AsyncStorage, no new raw `MMKV` instances, no store importing another store's storage singleton.
- [ ] Never implement a new blur/glass surface, modal/sheet, settings row, or grid cell from scratch — extend `Surface`/`Sheet`/`Row`/`GridCell`. If the existing primitive can't express what you need, extend the primitive (with a new variant/prop), don't build a parallel one.
- [ ] Never hand-roll a new long-press/drag/ghost gesture implementation — extend `useDraggable`/`useDropTarget`. Three independent versions of this already existed; a fourth is the failure mode to prevent.
- [ ] Never use a bare page-index literal (`0`/`1`/`2`) for pager logic — always `PageId.Root`/`PageId.Tiles`/`PageId.Stem` from `consts/pages.ts`.
- [ ] Never duplicate the hidden-apps filter or the hide/uninstall/system-app action logic at a new call site — use `useVisibleApps`/`useAppActions`.
- [ ] Never let a config plugin or build script hardcode a machine-specific path (the JDK path in `withJavaHome.js` was the concrete instance) — always read from environment/config with a clear failure message if missing.
- [ ] Never leave two files that do the same thing (like `src/settings/tiles.ts` vs `src/stores/tiles.ts`) — if you're not sure whether something is used, grep for its imports before assuming it's safe to leave.

## Why: Findings From Codebase Audit

A full read-through of `src/**`, root `hooks/`, `utils/`, `contexts/`, `modules/**` (native Android source + JS bridges), `app.json`, and `plugins/**` surfaced these concrete problems. Treat this as ground truth — no need to re-derive it, though you should re-verify specifics against current file contents before editing, since the plan may lag actual code slightly.

### 1. Split source tree
`tsconfig.json`'s `@/*` maps to `./src/*`, but `hooks/`, `utils/`, `contexts/` live at the **repo root**, outside `src/`, wired in only via separate tsconfig path entries (e.g. `@/hooks` → root `hooks/`). Two parallel trees glued together by path overrides, with no clear rule for "where does new code go."

### 2. Three inconsistent persistence mechanisms
- `src/settings/index.ts` — MMKV, one MMKV key per field, hand-rolled `load<K>()`/`save<K>()`, and it **exports the raw `mmkv` singleton**, leaking a storage implementation detail to other modules.
- `src/stores/tiles.ts` — MMKV, but imports that *same* `mmkv` singleton from `@/settings` (implicit coupling to settings' internals), one JSON blob under key `tiles_layout`, with its own independently hand-rolled load/save (not shared with settings').
- `src/settings/tiles.ts` — a **byte-for-byte dead duplicate** of `src/stores/tiles.ts`. Nothing imports it. Delete it.
- `src/stores/installedApps.ts` — uses **AsyncStorage** (a different library entirely), async hydration with manual `ready`/`loading` flags and a cache-then-refresh pattern, its own independent load/save helpers.
- None of the three stores use zustand's built-in `persist` middleware, despite it existing for exactly this. No shared typed persistence helper anywhere.
- The settings store is a god-object mixing UI state (`currentPage`, `isSearching`, `blurEnabled`), device state (`isHomeApp` — notably **not persisted**, inconsistent with the rest of the store), and app-hiding domain logic (`hiddenAppPackages`, `hideApp`/`unhideApp`/`isAppHidden`).

### 3. Native modules: duplicated, ad hoc JS typing
All 3 Kotlin modules (`iconpack-module`, `lineart-module`, `shortcuts-module`) are internally fine — consistent Promise-based `AsyncFunction` style — but **none ships its own typed `index.ts`**. Instead `requireNativeModule<T>("X")` is called ad hoc from JS in multiple places with hand-typed interfaces declared independently each time:
- `hooks/useAppShortcuts.ts` declares an `AppShortcut` bridge + a module-level cache `Map`.
- `src/search/handlers/shortcuts.ts` **fully re-declares and duplicates** the same shortcuts bridge under a different type name (`Shortcut`) with its **own separate cache `Map`**, instead of reusing the hook above — meaning there are two independent caches of the same native data that can disagree with each other.
- `hooks/useIconPacks.ts` wraps `IconPackModule` with renamed methods (`getIconPacks` → `listPacks`).
- `hooks/useLineArtIcon.ts` wraps `LineArtModule` directly, no shared typing layer.
- `hooks/useResolvedAppIcon.ts` orchestrates icon-source resolution (system / line-art / icon-pack) combining `useSettings` + `useIconPacks` + `useLineArtIcon`, with nontrivial branching and a manual `useRef` concurrency guard.

### 4. UI pattern duplication (from component-by-component audit)
1. **Blur/glass surfaces** implemented 3 independent ways: `src/components/ui/BlurredView.tsx` (the correct one — settings-aware, respects `blurEnabled`), `src/components/ui/Button.tsx`'s hand-rolled `BlurTargetView`+`BlurView` (ignores the `blurEnabled` setting entirely, uses a different `blurMethod` string than `BlurredView`), and ad hoc opaque `View`s with hardcoded `rgba`/hex colors in `AppContextMenuModal.tsx`/`NewFolderModal.tsx` (no blur at all, just flat dark cards).
2. **Modals/sheets**: 4 distinct approaches coexist — raw RN `Modal` + manual backdrop `Pressable` + `stopPropagation` card (`AppContextMenuModal.tsx`, `NewFolderModal.tsx`), a custom absolutely-positioned `Modal` used as a radial menu (`Leaf.tsx`), and `@gorhom/bottom-sheet` + a custom blurred backdrop (`BottomSheet.tsx`, i.e. `BlurredBackdrop`).
3. **Drag-and-drop** implemented 3 independent times: `TileGrid.tsx`'s internal `DraggableAppTile`/`FolderTileView`, `DraggableAppGridIcon.tsx` (cross-pager drag from the app drawer into Tiles), and conceptually `Leaf.tsx`'s own worklet-based drag-to-select hit-testing for its radial menu. All three hand-roll `Gesture.Pan().activateAfterLongPress(...)`, a shared-value-driven "ghost" that follows the finger, `runOnJS`-throttled hover hit-testing, and manual composition with the outer pager gesture via `.simultaneousWithExternalGesture(...)`. Drop-target hit-testing is centralized in `utils/dropTargets.ts`, but as a **global mutable module-level `Map`** (not scoped/testable React state), with a fragile `setInterval(120ms)` re-measurement workaround during drags — the code comments explicitly acknowledge this is a workaround for stale rects caused by the pager.
4. `DraggableAppGridIcon.tsx` additionally hand-rolls a "hold vs. drag" disambiguation via a raw `setTimeout` (`MODAL_HOLD_MS = 150`) racing against pan-gesture movement.
5. **Settings-row primitives duplicated 3x**: `SettingsRow.tsx`, `SettingsRowHeader` (same file), and `SettingToggle.tsx` all implement the same icon+label row layout with copy-pasted style objects.
6. **Grid-cell/card primitives duplicated**: `AppGridIcon.tsx`, `SettingsEntry.tsx` (grid variant), and `TileGrid.tsx`'s folder/new-folder tiles all repeat `aspectRatio: 0.68` and near-identical padding/border-radius styling independently.
7. **`AppGrid.tsx` vs `AppList.tsx`**: ~70% overlapping logic — both independently read `useInstalledApps` + `useSettings`, both filter hidden apps via the identical line `apps.filter(a => !hiddenAppPackages.includes(a.packageName))`, both use twin grouping functions (`groupByLetterGrid` vs `groupByLetter`), both render a trailing `SettingsEntry` footer — none of this is shared.
8. **Hide/uninstall/system-app action logic** duplicated verbatim between `AppContextMenuModal.tsx` and `src/app/app-details.tsx` (same `isSystemApp` → `openAppDetails` branch, same try/catch-swallow uninstall call).
9. `src/context/PagerGestureContext.ts` co-locates 3 unrelated contexts (`PagerGestureContext`, `PagerNavContext`, `DragSessionContext`) in one file, and hardcodes a magic `TILES_PAGE_INDEX = 1` constant that is silently coupled to the tab order defined in `src/app/(tabs)/_layout.tsx` — reordering pages there would silently break drag-to-tiles logic with no compile error.
10. `src/components/ui/Search.tsx` is a large multi-responsibility component: search-bar UI + animated dropdown panel + keyboard-height tracking + Android back-button handling + multi-handler search orchestration + view-mode-aware result slicing, all inline, with magic numbers (`MAX_LIST_APPS = 3`, slice counts `4`/`3`) and one dead redundant ternary branch in the placeholder-text logic.
11. Color/typography literals (`#161616`, `#FF4D4D`, various `rgba(255,255,255,0.0x)`) are hardcoded in several places instead of consistently using `src/consts/colors.ts`'s `Colors` token object, which is otherwise fine but underused.
12. `plugins/withJavaHome.js` hardcodes a developer-machine-specific JDK path (`C:/Program Files/Eclipse Adoptium/jdk-...`) into `org.gradle.java.home` with no environment-variable fallback — this will silently misconfigure/break builds on any other machine or CI runner.

### What's already clean (carry forward largely as-is)
`src/search/types.ts`, `src/consts/colors.ts`, `contexts/BlurTargetContext.tsx`, `utils/appGrouping.ts` (pure functions, though its two near-twin functions should collapse into one), `hooks/useAppFonts.ts`, `SectionHeader.tsx`/`Switch.tsx`/`AppEntry.tsx`/`LoadingView.tsx`, and the Kotlin native module implementations themselves (just need a proper typed JS wrapper layer on top).

## Target Structure

Collapse everything into one `src/` tree; delete root-level `hooks/`, `utils/`, `contexts/` and their separate tsconfig path entries (end state: a single `@/*` → `./src/*` mapping).

```
src/
  app/                # expo-router screens (routing/behavior unchanged)
    (tabs)/
      _layout.tsx
      index.tsx          # Root
      tiles.tsx
      stem.tsx
    app-details.tsx
    settings.tsx
    index.tsx
  native/             # NEW — sole home of requireNativeModule calls
    iconpack/index.ts
    lineart/index.ts
    shortcuts/index.ts
  data/               # NEW — replaces settings/ + stores/
    storage.ts          # one typed MMKV persistence helper (zustand `persist` + MMKV StateStorage adapter)
    uiStore.ts           # currentPage, isSearching, blurEnabled, isHomeApp (unpersisted)
    hiddenAppsStore.ts   # hiddenAppPackages, hideApp/unhideApp/isAppHidden
    tilesStore.ts
    installedAppsStore.ts  # migrated off AsyncStorage onto MMKV
  ui/                 # NEW — shared primitives replacing scattered duplicates
    Surface.tsx          # single blur/glass primitive
    Sheet.tsx            # single modal/sheet system (gorhom bottom-sheet based)
    Row.tsx              # settings-row primitive (variants: toggle/nav/header)
    GridCell.tsx          # icon/card grid primitive
    dnd/
      dropRegistry.ts
      useDraggable.ts
      useDropTarget.ts
  components/          # feature components (AppGrid, AppList, TileGrid, Search/, etc.)
  hooks/
    useAppActions.ts      # NEW — shared hide/uninstall/details logic
    useVisibleApps.ts      # NEW — shared AppGrid/AppList selector
    useAppShortcuts.ts
    useIconPacks.ts
    useLineArtIcon.ts
    useResolvedAppIcon.ts
    useAppFonts.ts
  context/
    BlurTargetContext.tsx
    PagerGestureContext.ts / PagerNavContext.ts / DragSessionContext.ts  # split apart
  search/              # types.ts + handlers, unchanged shape
  consts/
    colors.ts
    pages.ts            # NEW: PageId enum, single source of truth for page order
  utils/
    appGrouping.ts
```

## Key Design Decisions

1. **Persistence — one mechanism.** MMKV everywhere (drop AsyncStorage from installed-apps). One typed helper in `src/data/storage.ts` wrapping zustand's `persist` middleware with an MMKV `StateStorage` adapter — no more hand-rolled `load<K>/save<K>` per store, no store importing another store's storage singleton directly. Split the settings god-object into `uiStore` / `hiddenAppsStore` / `tilesStore` / `installedAppsStore`, each owning its own concern and MMKV key(s). `isHomeApp` stays explicitly unpersisted via `persist`'s `partialize` option, instead of silently living unpersisted inside an otherwise-persisted object.

2. **Native modules — one typed wrapper per module.** `src/native/{iconpack,lineart,shortcuts}/index.ts` is the *only* place each calls `requireNativeModule`. This directly eliminates the duplicated shortcuts bridge — `src/search/handlers/shortcuts.ts` should import `ShortcutsModule` from `src/native/shortcuts` instead of re-declaring its own type and cache. Hooks (`useIconPacks`, `useLineArtIcon`, `useAppShortcuts`) become thin consumers of these wrappers; `useResolvedAppIcon` keeps its orchestration role but composes clean typed APIs instead of raw modules.

3. **Shared UI primitives** replace the duplicated patterns:
   - `Surface` — single settings-aware blur/glass component, replacing `BlurredView`, `Button.tsx`'s hand-rolled blur, and the hardcoded-rgba opaque `View`s in the modals. `Button` becomes a thin wrapper composing `Surface`.
   - `Sheet` — standardizes on `@gorhom/bottom-sheet` (already a dependency, already the best-implemented pattern via `BottomSheet.tsx`), replacing the other 3 raw-`Modal` approaches. Where `Leaf`'s radial menu genuinely needs custom positioning, keep it distinct but reuse `Sheet`'s backdrop/dismiss handling rather than its own raw `Modal`.
   - `Row` — merges `SettingsRow` / `SettingsRowHeader` / `SettingToggle` into one primitive with variant props.
   - `GridCell` — merges `AppGridIcon`, `SettingsEntry` (grid variant), and `TileGrid`'s folder tiles, owning the repeated `aspectRatio: 0.68` styling in one place.
   - **Drag-and-drop** (`src/ui/dnd/`) — the highest-value consolidation. `dropRegistry.ts` replaces the global mutable `Map` in `utils/dropTargets.ts` with a scoped registry; replace the `setInterval(120ms)` re-measure workaround with remeasurement driven by layout events / pager gesture callbacks instead of blind polling. `useDraggable`/`useDropTarget` replace the three independent hand-rolled drag implementations (`TileGrid`'s internal tiles, `DraggableAppGridIcon`, and the `MODAL_HOLD_MS` timeout-race) with one configurable, testable implementation shared by all three call sites.

4. **Shared selectors/hooks** to remove verbatim-duplicated logic:
   - `useVisibleApps()` — the hidden-apps filtering logic duplicated identically in `AppGrid` and `AppList`.
   - `useAppActions(pkg)` — the hide/unhide/isSystemApp/openDetails/uninstall logic duplicated verbatim between `AppContextMenuModal.tsx` and `app-details.tsx`.
   - Collapse `groupByLetter`/`groupByLetterGrid` in `utils/appGrouping.ts` into one parameterized function.

5. **Fix the page-index coupling.** `src/consts/pages.ts` exports a `PageId` enum (`Root = 0, Tiles = 1, Stem = 2`) as the single source of truth; `(tabs)/_layout.tsx` and the pager/drag contexts use it instead of the magic `TILES_PAGE_INDEX = 1` literal currently buried in `PagerGestureContext.ts`. Split that file's three co-located contexts into their own files.

6. **Search decomposition.** Break `src/components/ui/Search.tsx` into `components/Search/{Search.tsx, SearchDropdown.tsx, useSearchKeyboard.ts}` — bar UI, dropdown rendering, and keyboard/back-button handling as separate concerns — with named constants replacing magic slice/count numbers and the dead ternary branch removed.

## Sequenced Migration Plan

Work directly in the tree, phase by phase, keeping `npx expo run:android` working after each phase — **no big-bang flip**, since this is a solo-maintained app that needs to stay usable throughout.

### Phase 0 — Quick fixes (do first; trivial, no dependencies)
- Delete dead file `src/settings/tiles.ts` (byte-for-byte duplicate of `src/stores/tiles.ts`, confirmed imported nowhere).
- Fix `plugins/withJavaHome.js` to read `process.env.JAVA_HOME` (with a clear fallback/error) instead of a hardcoded developer-machine path.

### Phase 1 — Foundations (native + persistence)
Everything else depends on these.
1. Build `src/native/{iconpack,lineart,shortcuts}/index.ts`. Migrate `useIconPacks`, `useLineArtIcon`, `useAppShortcuts`, and `search/handlers/shortcuts.ts` onto them **one at a time**, verifying app-drawer search results and icon rendering still work after each swap.
2. Build `src/data/storage.ts` + the four split stores (`uiStore`, `hiddenAppsStore`, `tilesStore`, `installedAppsStore`). Migrate consumers store-by-store — start with `hiddenAppsStore` (smallest surface), end with `installedAppsStore`'s AsyncStorage→MMKV migration (verify app list still loads/caches/refreshes correctly).

### Phase 2 — Core UI primitives
Order by dependency/risk:
1. `Surface` first (used by nearly everything) — swap `BlurredView` and `Button`'s internal blur onto it, replace the hardcoded-rgba modal backgrounds.
2. `Row`, `GridCell` next — low risk, localized to the settings screen and grid displays.
3. `Sheet` — migrate `BottomSheet.tsx`'s usage first (already compatible), then convert `AppContextMenuModal`/`NewFolderModal` off raw `Modal`.
4. Drag-and-drop (`useDraggable`/`useDropTarget`/`dropRegistry`) last, one call site at a time: `TileGrid`'s internal drag first (self-contained) → `DraggableAppGridIcon` (cross-pager, ideally after Phase 3's `PageId` fix) → evaluate whether `Leaf`'s selection interaction should adopt the same registry.

### Phase 3 — Screens & context cleanup
- `consts/pages.ts` + split `PagerGestureContext.ts` into 3 files; update `(tabs)/_layout.tsx` and drag code to use `PageId` instead of the magic index.
- `useAppActions` hook, wired into `AppContextMenuModal` and `app-details.tsx`.
- `useVisibleApps` + collapsed grouping function, wired into `AppGrid`/`AppList`.
- Break `Search.tsx` into the `Search/` subfolder.
- Flatten `settings.tsx` to consume the new stores/hooks directly instead of calling `RNLauncherKitHelper` inline.

### Phase 4 — Structural cleanup
- Physically move root `hooks/`, `utils/`, `contexts/` content into `src/`; delete the old root paths; collapse tsconfig to a single `@/*` mapping.
- Delete now-unused old files (`utils/dropTargets.ts`, old `settings/`/`stores/` files) once all consumers are confirmed migrated.

## Critical Files (representative, not exhaustive)
- `src/data/storage.ts`, `src/data/{uiStore,hiddenAppsStore,tilesStore,installedAppsStore}.ts`
- `src/native/shortcuts/index.ts` (+ `iconpack/`, `lineart/` siblings)
- `src/ui/Surface.tsx`, `src/ui/Sheet.tsx`, `src/ui/Row.tsx`, `src/ui/GridCell.tsx`
- `src/ui/dnd/dropRegistry.ts`, `useDraggable.ts`, `useDropTarget.ts`
- `src/consts/pages.ts`, `src/context/PagerGestureContext.ts` (to be split)
- `src/hooks/useAppActions.ts`, `src/hooks/useVisibleApps.ts`

## Verification

This is Android-only and native-module-heavy (icon packs, line-art rendering, shortcuts, launcher intents) — verify each phase on a real device/emulator with `npx expo run:android` rather than relying on type-checking alone:

- **Phase 1**: app list loads/refreshes correctly, search still returns apps/shortcuts/web results, icon rendering (system/line-art/icon-pack) unchanged, tiles persist across relaunch.
- **Phase 2**: blur toggle still works app-wide, all sheets/modals open and dismiss correctly, drag-and-drop (drawer→tiles, tile reorder, into/out of folders) works with no dropped gestures or stale hit-testing.
- **Phase 3**: pager still swipes/snaps correctly across all 3 pages, hide/uninstall/app-details actions behave identically from both entry points, settings screen fully functional.
- **Phase 4**: clean `npx expo run:android` build succeeds with the collapsed tree and single tsconfig path; `expo lint`/`tsc` clean.

## Before Writing Any Code

1. Re-read `AGENTS.md` at repo root — Expo v57 docs (https://docs.expo.dev/versions/v57.0.0/) are the source of truth; do not assume older Expo/RN APIs still apply.
2. Re-read the **Engineering Principles** and **Anti-Patterns Checklist** sections above before starting each phase, not just once at the start of the project — they're what keeps this rewrite from regressing into the same state as the original codebase.
3. Spot-check that the specific files/lines named above still match current repo state — this plan was written from a point-in-time audit and the code may have moved since.
4. Follow the phase order — do not skip to UI primitives before the persistence/native foundation is in place, since later phases assume the new stores/wrappers already exist.
5. At the end of each phase, do a self-check against the Anti-Patterns Checklist before moving to the next phase — it's much cheaper to catch a reintroduced duplicate right after writing it than after three more phases are built on top of it.
