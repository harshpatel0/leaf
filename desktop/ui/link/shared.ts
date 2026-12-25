import type { StoreApi } from 'zustand';

import { leads } from './host';

/** Keeps a store the same in all of LeafDesk's windows, which otherwise have their own of everything. Only in memory. A window that opens gets what the main one has. */
export function share<T extends object>(name: string, store: Pick<StoreApi<T>, 'getState' | 'setState' | 'subscribe'>): void {
  const others = new BroadcastChannel(`leafdesk.${name}`);
  let hearing = false;
  others.onmessage = ({ data }: MessageEvent<{ now: T } | 'what'>) => {
    if (data === 'what') {
      if (leads) others.postMessage({ now: store.getState() });
      return;
    }
    hearing = true;
    store.setState(data.now);
    hearing = false;
  };
  store.subscribe((now) => {
    if (!hearing) others.postMessage({ now });
  });
  if (!leads) others.postMessage('what');
}
