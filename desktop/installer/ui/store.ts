import { create } from 'zustand';

import type { NewVersion, UpdateChoices } from '../../ui/link/host';

import { host, type Phone, type Progress } from './host';

const OFTEN = 1500;
const ASK_AGAIN = 10_000;

type Doing =
  | { now: 'looking' }
  | { now: 'installing'; phone: Phone; progress: Progress }
  | { now: 'done'; phone: Phone }
  | { now: 'failed'; phone: Phone; why: string };

interface Installer {
  /** The newest Leaf. Null: not known yet. */
  newest: { version: string; size: number } | null;
  /** Why it isn't. */
  offline: string | null;
  phones: Phone[];
  /** Why phones can't be looked for. */
  trouble: string | null;
  /** The one you picked, by its serial number, when there are several. */
  chosen: string | null;
  doing: Doing;
  /** Null until the Rust side has said. */
  choices: UpdateChoices | null;
  /** A newer Leaf Installer. */
  update: NewVersion | null;
  /** How much of it has downloaded, out of 100. Null: it isn't. */
  getting: number | null;
  /** Why it didn't go in. */
  updateWhy: string | null;
}

export const useInstaller = create<Installer>(() => ({ newest: null, offline: null, phones: [], trouble: null, chosen: null, doing: { now: 'looking' }, choices: null, update: null, getting: null, updateWhy: null }));
const { setState: set, getState: get } = useInstaller;

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Keeps an eye out for phones: one may be plugged in, or allow this computer, at any moment. */
export function watch(): () => void {
  let next: ReturnType<typeof setTimeout>;
  let here = true;
  let asking: ReturnType<typeof setTimeout>;
  // Until it's known: the internet may come back.
  const ask = async () => {
    await host.newest().then((newest) => set({ newest, offline: null }), (e: unknown) => set({ offline: words(e) }));
    if (here && !get().newest) asking = setTimeout(() => void ask(), ASK_AGAIN);
  };
  const look = async () => {
    // The phone has enough to do.
    if (get().doing.now === 'looking') await host.phones().then((phones) => set({ phones, trouble: null }), (e: unknown) => set({ phones: [], trouble: words(e) }));
    if (here) next = setTimeout(() => void look(), OFTEN);
  };
  void ask();
  void look();
  void host.updateChoices().then((choices) => set({ choices }), () => {});
  // Nobody asked, so a failure isn't mentioned.
  host.lookForUpdate().then((update) => set({ update }), () => {});
  return () => {
    here = false;
    clearTimeout(next);
    clearTimeout(asking);
  };
}

export const choose = (hardware: string | null) => set({ chosen: hardware });

/** Gets the newer Leaf Installer. When it works, this one closes. */
export async function update(): Promise<void> {
  if (get().getting !== null) return;
  set({ getting: 0, updateWhy: null });
  await host.update((getting) => set({ getting })).catch((e: unknown) => set({ getting: null, updateWhy: words(e) }));
}

export async function install(phone: Phone): Promise<void> {
  if (get().doing.now === 'installing' || get().getting !== null) return;
  set({ doing: { now: 'installing', phone, progress: { copying: false, part: 0 } } });
  try {
    await host.install(phone.serial, (progress) => {
      if (get().doing.now === 'installing') set({ doing: { now: 'installing', phone, progress } });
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
