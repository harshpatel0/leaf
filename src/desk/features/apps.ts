import { applicationId } from 'expo-application';

import { useAppOverridesStore } from '@/data/appOverridesStore';
import { useHiddenAppsStore } from '@/data/hiddenAppsStore';
import { useIconPackStore } from '@/data/iconPackStore';
import { useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';
import { isShortcutKey, shelfKey, usePinnedStore, useShortcutRefsStore, type ShortcutRef } from '@/data/pinnedStore';
import { useTilesStore } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';
import { deskDid } from '@/desk/activity';
import { answering, LOOK_ONLY, type DeskFeature } from '@/desk/feature';
import type { DeskApp, DeskApps } from '@/desk/format';
import { AskError } from '@/external/question';
import { launchApp } from '@/native/apps';
import { launchShortcut } from '@/native/shortcuts';

/** Those you see in Leaf. What you've hidden stays hidden, and Leaf's own entry only opens its settings. */
function visible(): InstalledApp[] {
  const hidden = new Set(useHiddenAppsStore.getState().hiddenAppPackages);
  return useInstalledAppsStore.getState().apps.filter((app) => !hidden.has(app.packageName) && app.packageName !== applicationId);
}

/** As useResolvedAppIcon has it, but for line art, which is only ever drawn on the phone. */
export function iconOf({ packageName, iconUri }: InstalledApp): string | undefined {
  const pack = useUiStore.getState().iconSource === 'iconpack' ? useIconPackStore.getState().iconsByPackage[packageName] : undefined;
  return useAppOverridesStore.getState().overrides[packageName]?.iconUri ?? pack ?? iconUri ?? undefined;
}

const told = (app: InstalledApp): DeskApp => ({ app: app.packageName, name: app.label, icon: iconOf(app), ...(app.webApp ? { web: true } : null) });

/** The shortcut with this name, as its tile has it. */
function shortcutOf(key: string): ShortcutRef | undefined {
  const tile = usePinnedStore.getState().items.find((item) => item.kind === 'shortcut' && shelfKey(item) === key);
  return tile?.kind === 'shortcut' ? tile : useShortcutRefsStore.getState().refs[key];
}

/** What Tiles shows: pinned apps even when they're hidden from the list, but not in a drawer, and shortcuts in both. */
function appsNow(): DeskApps {
  const installed = new Map(useInstalledAppsStore.getState().apps.map((app) => [app.packageName, app]));
  const apps = visible();
  const listed = new Set(apps.map((app) => app.packageName));
  const tucked = new Map<string, DeskApp>();
  const those = (names: string[], hidden: boolean) =>
    names.filter((name) => {
      if (listed.has(name) || (hidden && tucked.has(name))) return true;
      if (isShortcutKey(name)) {
        const shortcut = shortcutOf(name);
        const of = shortcut && installed.get(shortcut.packageName);
        // Only Leaf can open one, as with a web app.
        if (shortcut) tucked.set(name, { app: name, name: shortcut.label, icon: shortcut.iconUri ?? (of && iconOf(of)), web: true });
        return shortcut !== undefined;
      }
      const app = hidden && name !== applicationId ? installed.get(name) : undefined;
      if (app) tucked.set(name, told(app));
      return app !== undefined;
    });
  const pinned = usePinnedStore.getState().items.flatMap((item): DeskApps['pinned'] => {
    if (item.kind === 'card') return [];
    if (item.kind !== 'folder') return those([shelfKey(item)], true);
    const inside = those(item.packageNames, true);
    return inside.length > 0 ? [{ folder: item.id, name: item.name, apps: inside }] : [];
  });
  const drawers = useTilesStore
    .getState()
    .drawers.map(({ id, name, iconKey, packageNames }) => ({ id, name, icon: iconKey, apps: those(packageNames, false) }))
    .filter(({ apps: inside }) => inside.length > 0);
  return { apps: apps.map(told), tucked: [...tucked.values()], pinned, drawers, tiles: useTilesStore.getState().tileSettings };
}

/** Opens one of those on the phone, and says what it's called. Undefined when it isn't one. */
async function open(name: string): Promise<{ label: string; opened: boolean } | undefined> {
  const now = appsNow();
  const found = [...now.apps, ...(now.tucked ?? [])].find(({ app }) => app === name);
  if (!found) return undefined;
  const shortcut = isShortcutKey(name) ? shortcutOf(name) : undefined;
  const app = useInstalledAppsStore.getState().apps.find(({ packageName }) => packageName === name);
  const of = shortcut ?? app?.webApp;
  const opened = of ? await launchShortcut(of.packageName, of.shortcutId) : app ? launchApp(app.packageName, app.activityName) : false;
  return { label: found.name, opened: opened !== false };
}

/** Your apps as Tiles and the Drawer page have them, and opening one on the phone. */
export const apps: DeskFeature = {
  hear: {
    ask: answering({
      apps: appsNow,
      openApp: async ({ app: name }, { id, may }) => {
        if (!may.includes('edit')) throw new AskError(LOOK_ONLY);
        const app = await open(name);
        if (!app) throw new AskError('That app is no longer on your phone');
        if (!app.opened) throw new AskError('Your phone couldn’t open that');
        deskDid(id, `Opened ${app.label}`);
        return true;
      },
    }),
  },
};
