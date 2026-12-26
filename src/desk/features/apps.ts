import { applicationId } from 'expo-application';

import { useAppOverridesStore } from '@/data/appOverridesStore';
import { useHiddenAppsStore } from '@/data/hiddenAppsStore';
import { useIconPackStore } from '@/data/iconPackStore';
import { useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';
import { usePinnedStore } from '@/data/pinnedStore';
import { useTilesStore } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';
import { deskDid } from '@/desk/activity';
import { answering, LOOK_ONLY, type DeskFeature } from '@/desk/feature';
import type { DeskApps } from '@/desk/format';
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

function appsNow(): DeskApps {
  const apps = visible();
  const known = new Set(apps.map((app) => app.packageName));
  // Shortcuts are left out: only the phone can open those.
  const those = (names: string[]) => names.filter((name) => known.has(name));
  return {
    apps: apps.map((app) => ({ app: app.packageName, name: app.label, icon: iconOf(app), ...(app.webApp ? { web: true } : null) })),
    pinned: usePinnedStore.getState().items.flatMap((item): DeskApps['pinned'] => {
      if (item.kind === 'app') return those([item.packageName]);
      const inside = item.kind === 'folder' ? those(item.packageNames) : [];
      return item.kind === 'folder' && inside.length > 0 ? [{ folder: item.id, name: item.name, apps: inside }] : [];
    }),
    drawers: useTilesStore
      .getState()
      .drawers.map(({ id, name, iconKey, packageNames }) => ({ id, name, icon: iconKey, apps: those(packageNames) }))
      .filter(({ apps: inside }) => inside.length > 0),
  };
}

/** Your apps as Tiles and the Drawer page have them, and opening one on the phone. */
export const apps: DeskFeature = {
  hear: {
    ask: answering({
      apps: appsNow,
      openApp: async ({ app: name }, { id, may }) => {
        if (!may.includes('edit')) throw new AskError(LOOK_ONLY);
        const app = visible().find(({ packageName }) => packageName === name);
        if (!app) throw new AskError('That app is no longer on your phone');
        const opened = app.webApp ? await launchShortcut(app.webApp.packageName, app.webApp.shortcutId) : launchApp(app.packageName, app.activityName);
        if (opened === false) throw new AskError('Your phone couldn’t open that');
        deskDid(id, `Opened ${app.label}`);
        return true;
      },
    }),
  },
};
