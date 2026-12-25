import { useConnectionsStore, type ServiceId } from '@/data/connectionsStore';
import type { DeskFeature } from '@/desk/feature';
import type { ToDesk } from '@/desk/format';

/** Services whose cards LeafDesk draws. It has the same list, with where each key may go (service_keys.rs). */
const SHARED: ServiceId[] = ['tomtom', 'google-maps', 'tmdb', 'youtube', 'genius', 'tavily'];

/** Your keys from Settings → Connections, so cards that need one work on the computer as well. */
export const serviceKeys: DeskFeature = {
  permission: 'keys',
  watch: (changed) => useConnectionsStore.subscribe((now, before) => now.keys !== before.keys && changed()),
  join: (send) => {
    let told: unknown;
    return () => {
      const { keys } = useConnectionsStore.getState();
      if (keys === told) return;
      const message: ToDesk = { t: 'keys', keys: Object.fromEntries(SHARED.flatMap((id) => (keys[id] ? [[id, keys[id]]] : []))) };
      if (send(message)) told = keys;
    };
  },
};
