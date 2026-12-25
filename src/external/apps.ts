import { AppState } from 'react-native';

import { useRootStore } from '@/data/rootStore';
import { appUrl } from '@/external/address';
import { loadActions, markOutdated, refreshDescription } from '@/external/answers';
import { markGlanceOutdated } from '@/external/glance';
import { isExternal, isTrusted, remoteData, thisPhone, useRemoteStore, type CardServer } from '@/external/store';
import { onAppCardsChanged, watchCardApps, type CardApp } from '@/native/appCards';

/** Cards from other apps on the phone: trusting them, and hearing when they have something new. */

const sourceFor = (packageName: string): CardServer | undefined => useRemoteStore.getState().servers.find((server) => server.app?.packageName === packageName);

/** Trusts an app and asks which cards it has, all switched on the first time. False if it didn't say. */
export async function trustApp({ packageName, label, certificate }: CardApp): Promise<boolean> {
  const store = useRemoteStore.getState();
  const app = { packageName, label, certificate, trustedOn: thisPhone() };
  const known = sourceFor(packageName);
  if (known) store.setApp(known.id, app);
  const id = known?.id ?? store.addServer({ url: appUrl(packageName), app, on: [], titles: {} }, { name: null, image: null, cards: [] });
  const isNew = !known || known.cards.length === 0;
  await refreshDescription(id);
  const now = sourceFor(packageName);
  if (isNew) for (const info of now?.cards ?? []) useRemoteStore.getState().setKindOn(id, info.kind, true);
  return (now?.cards.length ?? 0) > 0;
}

/** Switches an app off: Leaf stops asking it, and its cards say so until it's trusted again. */
export const distrustApp = (id: string): void => useRemoteStore.getState().setApp(id, { trustedOn: null });

const SHORTEST_DESCRIBE_MS = 10_000;

/** "parcels", "parcels/ataglance", "parcels/assistant", or "" for its list of cards. */
function onNews(packageName: string, path: string): void {
  const server = sourceFor(packageName);
  if (!server?.app || !isTrusted(server.app)) return;
  const [kind, part] = path.split('/');
  if (!kind || part === 'assistant') {
    if (Date.now() - server.describedAt < SHORTEST_DESCRIBE_MS) return;
    void (kind ? loadActions(server.id) : refreshDescription(server.id));
    return;
  }
  for (const card of useRootStore.getState().cards) {
    if (!isExternal(card) || remoteData(card).server !== server.id || remoteData(card).kind !== kind) continue;
    if (part === 'ataglance') markGlanceOutdated(card.id);
    else if (!part) markOutdated(card.id);
  }
}

/** Listens to the apps you trust, for as long as Leaf runs. */
export function startAppCardsSync(): void {
  const trusted = () => useRemoteStore.getState().servers.flatMap((server) => (server.app && isTrusted(server.app) ? [server.app.packageName] : []));
  let watched = '';
  const watch = (again: boolean) => {
    const packages = trusted();
    const key = packages.join(' ');
    if (key === watched && !(again && key)) return;
    watched = key;
    watchCardApps(packages);
  };
  watch(false);
  useRemoteStore.subscribe(() => watch(false));
  // One of them may have been put back or updated since.
  AppState.addEventListener('change', (state) => {
    if (state === 'active') watch(true);
  });
  onAppCardsChanged(({ packageName, path }) => onNews(packageName, path));
}
