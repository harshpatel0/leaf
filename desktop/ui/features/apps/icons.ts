import { leads } from '../../link/host';
import { fast, useLink } from '../../link/link';
import { iconAt } from '../../link/pictures';

import { refresh, useApps } from './store';

/** Enough to be done soon, without being in the way of what you're looking at. */
const AT_ONCE = 3;
/** Those that have been seen to since LeafDesk opened. */
const seen = new Set<string>();
let busy = false;

const load = (uri: string) =>
  new Promise<boolean>((done) => {
    const picture = new Image();
    picture.onload = () => done(true);
    picture.onerror = () => done(false);
    picture.src = uri;
  });

/** Gets every app's icon onto this computer while there's a fast connection, as over Bluetooth only those that are here are shown. */
async function fill() {
  if (busy || !fast()) return;
  busy = true;
  const { has } = useApps.getState();
  try {
    if (!has) return void refresh();
    const wanted = [...has.apps, ...(has.tucked ?? [])].flatMap(({ icon }) => (icon?.startsWith('file:') && !seen.has(icon) ? [icon] : []));
    const work = async () => {
      for (let icon = wanted.pop(); icon && fast(); icon = wanted.pop()) if (await load(iconAt(icon)!)) seen.add(icon);
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
  } finally {
    busy = false;
  }
  // They changed meanwhile.
  if (useApps.getState().has !== has) void fill();
}

/** One window does it for all of them. */
export function keepIcons(): void {
  if (!leads) return;
  useApps.subscribe((now, before) => now.has !== before.has && void fill());
  useLink.subscribe((now, before) => {
    if (now.phone !== before.phone) seen.clear();
    if (fast(now) && !fast(before)) void fill();
  });
}
