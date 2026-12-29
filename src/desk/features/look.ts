import { THEME_SHOWS_WALLPAPER } from '@/consts/colors';
import { useBackgroundStore } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import { keepWideBackground } from '@/data/wideBackground';
import type { DeskFeature } from '@/desk/feature';
import type { DeskLook } from '@/desk/format';
import { useDeskStore } from '@/desk/store';
import { exportSystemWallpaper, hasAllFilesAccess } from '@/native/apps';

/** The phone's own wallpaper, for when Leaf lets it show through rather than drawing a picture. */
let system: string | null = null;

function wallpaper(): string | null {
  const { source, photoUri, wide, systemUri } = useBackgroundStore.getState();
  if (!THEME_SHOWS_WALLPAPER[useUiStore.getState().theme]) return null;
  return source === 'photo' ? (wide && wide.of === photoUri ? wide.uri : photoUri) : source === 'system' ? systemUri : system;
}

function now(): DeskLook {
  const { theme, accent, accentTone, surfaceStyle, fontFamily, blurEnabled, compactCards, cheekyEmpty, slimPinned, folderOpen } = useUiStore.getState();
  const { drawerVertical, drawerHorizontal, useDrawers, hidePinnedTiles, rememberPullOut, pinnedStripOnRoot, showPinnedInRoot, jumpPinnedLook } = useUiStore.getState();
  const layout = { drawerVertical, drawerHorizontal, useDrawers, hidePinnedTiles, rememberPullOut, pinnedStripOnRoot, showPinnedInRoot, jumpPinnedLook };
  return { theme, accent, accentTone, surfaceStyle, fontFamily, blurEnabled, compactCards, cheekyEmpty, slimPinned, folderOpen, ...layout, seed: useBackgroundStore.getState().seed ?? null, wallpaper: wallpaper() };
}

/** The first message: what the computer may do, and Leaf's look, so LeafDesk's is the same. */
export const look: DeskFeature = {
  watch: (changed) => {
    let last = JSON.stringify(now());
    // These stores hold much else, which changes often.
    const check = () => {
      const next = JSON.stringify(now());
      if (next !== last) changed();
      last = next;
    };
    const readSystem = async () => {
      if (useBackgroundStore.getState().source !== 'none' || !hasAllFilesAccess()) return;
      system = (await exportSystemWallpaper().catch(() => null))?.uri ?? null;
      check();
    };
    // Too big for Bluetooth, so there it can wait.
    const widen = () => {
      if (wallpaper() && useDeskStore.getState().computers.some((c) => c.connected && c.fast)) void keepWideBackground();
    };
    void readSystem();
    widen();
    const stops = [
      useUiStore.subscribe(check),
      useDeskStore.subscribe(widen),
      useBackgroundStore.subscribe((state, before) => {
        check();
        if (state.photoUri !== before.photoUri || state.source !== before.source) widen();
        if (state.source !== before.source) void readSystem();
      }),
    ];
    return () => stops.forEach((stop) => stop());
  },
  join: (send, may) => {
    let told = '';
    return () => {
      const hello = { t: 'hello', may: may(), look: now() } as const;
      const json = JSON.stringify(hello);
      if (json !== told && send(hello)) told = json;
    };
  },
};
