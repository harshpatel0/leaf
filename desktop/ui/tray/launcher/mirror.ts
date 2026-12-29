/** Your phone's apps, drawers, pins and chats in Leaf's own stores, so its pages here are the ones on your phone. */
import { DEFAULT_DRAWER_ICON, DRAWER_ICONS, type DrawerIconKey } from '@/consts/drawerIcons';
import { useHiddenAppsStore } from '@/data/hiddenAppsStore';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { isShortcutKey, usePinnedStore, useShortcutRefsStore, type PinnedItem, type ShortcutRef } from '@/data/pinnedStore';
import { useTilesStore } from '@/data/tilesStore';
import type { DeskApp, DeskApps } from '@/desk/format';
import type { NativeMessageNotification } from '@/native/notifications';

import { changed, takenOver } from '../../../shims/phone';
import { openApp, refresh, useApps } from '../../features/apps/store';
import { answer, useNotifications } from '../../features/notifications';
import { useShown } from '../../features/shown';
import type { WindowFeature } from '../../link/feature';
import { tell, useLink } from '../../link/link';
import { iconAt } from '../../link/pictures';

/** The store is being filled from here, so a change in it isn't yours. */
let drawing = false;

/** A shortcut as its tile wants it, from what the phone calls it: `sc:<package>/<id>`. */
function refOf({ app, name, icon }: DeskApp): [string, ShortcutRef] {
  const slash = app.indexOf('/');
  return [app, { packageName: app.slice(3, slash), shortcutId: app.slice(slash + 1), label: name, iconUri: iconAt(icon) ?? null }];
}

function draw(has: DeskApps | null): void {
  drawing = true;
  // What only Tiles has: shortcuts, which Leaf draws and opens otherwise than apps, and apps you've hidden.
  const tucked = has?.tucked ?? [];
  const shortcuts = Object.fromEntries(tucked.filter(({ app }) => isShortcutKey(app)).map(refOf));
  const hidden = tucked.filter(({ app }) => !isShortcutKey(app));
  useShortcutRefsStore.setState({ refs: shortcuts });
  useHiddenAppsStore.setState({ hiddenAppPackages: hidden.map(({ app }) => app) });
  // A hidden one is still among the apps, or its tile would be empty. The hiding keeps it off the list.
  const installed = [...(has?.apps ?? []), ...hidden];
  useInstalledAppsStore.setState({
    apps: installed.map(({ app, name, icon }) => ({ packageName: app, activityName: null, label: name, iconUri: iconAt(icon) ?? null })),
    hasLoaded: has !== null,
    error: null,
  });
  const known = new Set(installed.map(({ app }) => app));
  const shelf: PinnedItem[] = (has?.pinned ?? []).flatMap((item): PinnedItem[] => {
    if (typeof item !== 'string') return [{ id: item.folder, kind: 'folder', name: item.name, packageNames: item.apps }];
    if (Object.hasOwn(shortcuts, item)) return [{ id: item, kind: 'shortcut', ...shortcuts[item] }];
    return known.has(item) ? [{ id: item, kind: 'app', packageName: item }] : [];
  });
  usePinnedStore.setState(({ items }) => ({ items: [...shelf, ...items.filter((item) => item.kind === 'card')] }));
  useTilesStore.setState({
    drawers: (has?.drawers ?? []).map(({ id, name, icon, apps: inside }) => ({ id, name, iconKey: Object.hasOwn(DRAWER_ICONS, icon) ? (icon as DrawerIconKey) : DEFAULT_DRAWER_ICON, packageNames: inside })),
    tileSettings: has?.tiles ?? {},
  });
  drawing = false;
}

/** Tiles are arranged on the phone: what's changed here goes back to how it was. */
function putBack(): void {
  if (drawing) return;
  tell('Arrange your apps and drawers on your phone.');
  queueMicrotask(() => draw(useApps.getState().has));
}

const shelfOf = (items: PinnedItem[]) => JSON.stringify(items.filter((item) => item.kind !== 'card'));

const chats = (): NativeMessageNotification[] =>
  useNotifications
    .getState()
    .list.filter((n) => n.messages)
    .map((n) => ({
      key: n.key,
      packageName: n.package ?? '',
      appLabel: n.app,
      title: n.title,
      isGroup: new Set(n.messages!.flatMap(({ sender }) => sender ?? [])).size > 1,
      postTime: n.time,
      iconUri: iconAt(n.picture ?? n.icon) ?? null,
      messages: n.messages!.map(({ sender, text, time }) => ({ sender, text, time, mime: null, uri: null })),
      canReply: n.canReply,
      actions: n.actions,
    }))
    // As Leaf has them: the newest at the bottom.
    .sort((a, b) => a.postTime - b.postTime);

export const mirror: WindowFeature = {
  name: 'mirror',
  allowed: () => void refresh(),
  start: () => {
    // Each time it comes up: an older Leaf doesn't say when you rearrange them.
    useShown.subscribe(({ on }) => on && void refresh());
    takenOver.launch = (name) => {
      const { has } = useApps.getState();
      const app = [...(has?.apps ?? []), ...(has?.tucked ?? [])].find((one) => one.app === name);
      if (app) openApp(app);
      return true;
    };
    takenOver.chats = {
      list: chats,
      reply: (key, text) => (answer({ t: 'answer', key, do: 'reply', text }), true),
      dismiss: (key) => answer({ t: 'answer', key, do: 'dismiss' }),
    };
    draw(useApps.getState().has);
    useApps.subscribe((now, before) => now.has !== before.has && draw(now.has));
    // A card that wants your apps (phoneCalls.ts) asks the phone for them itself, as Leaf would, and puts that over these.
    useInstalledAppsStore.subscribe((now, before) => !drawing && now.apps !== before.apps && draw(useApps.getState().has));
    // Icons are addressed by the phone they're from, and how fast it is.
    useLink.subscribe((now, before) => now.phone !== before.phone && draw(useApps.getState().has));
    useNotifications.subscribe((now, before) => now.list !== before.list && changed(['notifications']));
    useTilesStore.subscribe((now, before) => (now.drawers !== before.drawers || now.tileSettings !== before.tileSettings) && putBack());
    usePinnedStore.subscribe((now, before) => shelfOf(now.items) !== shelfOf(before.items) && putBack());
  },
};
