import { create } from 'zustand';

import { fast } from './link';

/** What's on its way from the phone while something older is shown, or some of it is missing: what to say, and how many are waited for. */
export const useFetching = create<Record<string, number>>()(() => ({}));

/** From now until what comes back is called. Only over Bluetooth, as anything else is there in a moment. */
export function fetching(what: string): () => void {
  if (fast()) return () => {};
  const add = (n: number) => useFetching.setState((now) => ({ [what]: Math.max(0, (now[what] ?? 0) + n) }));
  add(1);
  let over = false;
  return () => {
    if (!over) add(-1);
    over = true;
  };
}
