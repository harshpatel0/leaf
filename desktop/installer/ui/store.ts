import { create } from 'zustand';

import { host, type Phone } from './host';

const OFTEN = 1500;

type Doing =
  | { now: 'looking' }
  /** `part`: how much of it is on the phone, out of 1. */
  | { now: 'installing'; phone: Phone; part: number }
  | { now: 'done'; phone: Phone }
  | { now: 'failed'; phone: Phone; why: string };

interface Installer {
  /** The version of the Leaf that comes with this. */
  version: string | null;
  phones: Phone[];
  /** Why phones can't be looked for. */
  trouble: string | null;
  /** The one you picked, by its serial number, when there are several. */
  chosen: string | null;
  doing: Doing;
}

export const useInstaller = create<Installer>(() => ({ version: null, phones: [], trouble: null, chosen: null, doing: { now: 'looking' } }));
const { setState: set, getState: get } = useInstaller;

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Keeps an eye out for phones: one may be plugged in, or allow this computer, at any moment. */
export function watch(): () => void {
  let next: ReturnType<typeof setTimeout>;
  let here = true;
  const look = async () => {
    // The phone has enough to do.
    if (get().doing.now === 'looking') await host.phones().then((phones) => set({ phones, trouble: null }), (e: unknown) => set({ phones: [], trouble: words(e) }));
    if (here) next = setTimeout(() => void look(), OFTEN);
  };
  void host.bundled().then(({ version }) => set({ version }));
  void look();
  return () => {
    here = false;
    clearTimeout(next);
  };
}

export const choose = (hardware: string | null) => set({ chosen: hardware });

export async function install(phone: Phone): Promise<void> {
  if (get().doing.now === 'installing') return;
  set({ doing: { now: 'installing', phone, part: 0 } });
  try {
    await host.install(phone.serial, (part) => {
      if (get().doing.now === 'installing') set({ doing: { now: 'installing', phone, part } });
    });
    set({ doing: { now: 'done', phone } });
  } catch (e) {
    set({ doing: { now: 'failed', phone, why: words(e) } });
  }
}

/** Back to finding a phone. What was known of them is out of date. */
export const again = () => set({ doing: { now: 'looking' }, phones: [], chosen: null });

/** Whether `one` is a newer version than `other`. */
export function newer(one: string, other: string): boolean {
  return one.localeCompare(other, 'en', { numeric: true }) > 0;
}
