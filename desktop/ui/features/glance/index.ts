import { create } from 'zustand';

import type { DeskGlance } from '@/desk/format';

import type { WindowFeature } from '../../link/feature';
import { ask, connected } from '../../link/link';
import { ended } from '../transfers/take';
import { isShown, useShown } from '../shown';

import { Glance } from './Glance';

/** As it is on the phone. Never kept: it's about now. */
export const useGlance = create<{ list: DeskGlance[] }>()(() => ({ list: [] }));

/** What it says goes by the clock too: a meeting comes closer, a code runs out. */
const EVERY_MS = 60_000;
/** Several changes on the phone at once are one question. */
const SETTLE_MS = 800;

let asking = false;
/** There was something new while it was being asked. */
let again = false;
let soon: ReturnType<typeof setTimeout> | undefined;

/** The phone puts it together when asked, so only while someone's looking. */
async function look(dismiss?: string) {
  if (!isShown() || !connected()) return;
  if (asking && !dismiss) {
    again = true;
    return;
  }
  asking = true;
  try {
    const list = await ask('glance', { dismiss });
    if (connected()) useGlance.setState({ list: Array.isArray(list) ? list : [] });
  } catch {
    // A Leaf from before this doesn't answer. What's there may be old by now.
    useGlance.setState({ list: [] });
  } finally {
    asking = false;
    if (again) {
      again = false;
      lookSoon();
    }
  }
}

function lookSoon() {
  clearTimeout(soon);
  soon = setTimeout(() => void look(), SETTLE_MS);
}

/** Takes it off the phone's too, as it's one thing. */
export function dismiss(id: string): void {
  useGlance.setState(({ list }) => ({ list: list.filter((item) => item.id !== id) }));
  void look(id);
}

/** At a Glance: what matters now. */
export const glance: WindowFeature = {
  name: 'glance',
  start: () => {
    setInterval(() => void look(), EVERY_MS);
    useShown.subscribe(({ on }) => on && lookSoon());
  },
  allowed: lookSoon,
  hear: {
    notifications: lookSoon,
    cards: lookSoon,
    // Not word from TransTrack: asking has it look again, which would go round and round.
    changed: ({ what }) => void (what.includes('screenshots') ? look() : what.includes('media') && lookSoon()),
  },
  // The tray's window has no list of files, but copies a screenshot too.
  event: { file: ({ file }) => !file.toPhone && (file.state === 'done' || file.state === 'failed' || file.state === 'stopped') && ended(file.id, file.state === 'done') },
  gone: () => {
    clearTimeout(soon);
    useGlance.setState({ list: [] });
  },
  home: { place: 'left', Panel: Glance },
};
