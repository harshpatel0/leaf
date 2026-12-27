import { create } from 'zustand';

import { useWellbeingStore } from '@/data/wellbeingStore';
import { bounce } from '@/launch/bounce';

/** Where the phone is, apart from home: on a screen of Leaf's own, or in an app. */
export const usePlace = create<{ path: string; params: Record<string, string>; app: string | null; said: { words: string; at: number } | null }>(() => ({ path: '/', params: {}, app: null, said: null }));

/** Let through by "Take a breath", for the next time it's opened. */
export const allowed = new Set<string>();

export function launch(packageName: string): boolean {
  if (useWellbeingStore.getState().limits[packageName] && !allowed.delete(packageName)) usePlace.setState({ path: '/blocked', params: { pkg: packageName } });
  else usePlace.setState({ path: '/', app: packageName });
  return true;
}

/** Swiping up, on a phone. The tile it came from gives a little, as Leaf's do. */
export function goHome(): void {
  const { app } = usePlace.getState();
  usePlace.setState({ path: '/', params: {}, app: null });
  if (app) setTimeout(() => bounce(`app:${app}`), 180);
}

/** A short message at the bottom of the phone. */
export const say = (words: string): void => usePlace.setState({ said: { words, at: Date.now() } });
