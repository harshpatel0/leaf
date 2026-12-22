import { useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { darken, luminance } from '@/consts/colors';
import { mmkvStorage } from '@/data/storage';
import { getIconColor } from '@/native/apps';

/** Tile colours read from icons, by icon file. Kept, so tiles are right from the first frame next time. */
const useIconColourStore = create<{ colours: Record<string, string> }>()(
  persist(() => ({ colours: {} }), { name: 'canopy.iconColours', storage: createJSONStorage(() => mmkvStorage) }),
);

/** Updated apps get a new icon file, so old entries pile up: past this many, the oldest go. */
const KEEP = 600;
const SAVE_AFTER_MS = 80;

/** Asked for already this session, including any that couldn't be read. */
const asked = new Set<string>();
let arrived: Record<string, string> = {};
let timer: ReturnType<typeof setTimeout> | null = null;

/** Handed over together: a screenful of icons is one update and one save. */
function save() {
  timer = null;
  const entries = Object.entries({ ...useIconColourStore.getState().colours, ...arrived });
  arrived = {};
  useIconColourStore.setState({ colours: Object.fromEntries(entries.slice(-KEEP)) });
}

async function read(uri: string) {
  if (asked.has(uri)) return;
  asked.add(uri);
  const colour = await getIconColor(uri);
  if (!colour) return;
  arrived[uri] = tileColour(colour);
  timer ??= setTimeout(save, SAVE_AFTER_MS);
}

/** White text needs the tile no lighter than this (4.5:1). */
const MAX_FOR_WHITE = 0.18;
/** Lighter than this, the tile stays bright and takes black text. */
const BRIGHT = 0.5;

/** An icon's colour, made fit to be a tile: words read on it, and the icon stands out from it. */
export function tileColour(icon: string): string {
  const n = parseInt(icon.slice(1), 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const light = luminance(icon) ?? 0;
  // Black, white and grey icons: a slate they show up on.
  if (Math.max(...channels) - Math.min(...channels) < 24) return light < 0.2 ? '#3A4148' : '#647687';
  if (light > BRIGHT) return icon;
  for (let amount = 0.1; amount < 0.8; amount += 0.05) {
    const shade = darken(icon, amount);
    if ((luminance(shade) ?? 0) <= MAX_FOR_WHITE) return shade;
  }
  return darken(icon, 0.8);
}

/** The file to read an app's colour from: the icon it shows, or its own when that's line art (which has no colour). */
export function iconColourSource(shown: string | null, own: string | null): string | null {
  return shown?.startsWith('data:') ? own : shown;
}

/** The tile colour for an icon, or null until it's known (or there's no telling). */
export function useIconColour(uri: string | null): string | null {
  const colour = useIconColourStore((state) => (uri ? state.colours[uri] : undefined)) ?? null;
  useEffect(() => {
    if (uri && !colour && !uri.startsWith('data:')) void read(uri);
  }, [uri, colour]);
  return colour;
}
