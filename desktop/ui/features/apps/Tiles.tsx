import { AppWindow, MonitorSmartphone, Smartphone } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { DeskApp, DeskApps } from '@/desk/format';
import { Sheet } from '@/ui/Sheet';

import { may } from '../../link/link';
import { openMenu } from '../../parts/Menu';
import type { Mouse } from '../../parts/mouse';

import { AppIcon, Tile } from './AppTile';
import { openApp } from './store';

/** A folder or a drawer. */
export interface Group {
  name: string;
  apps: string[];
}

type Those = (names: string[]) => DeskApp[];

function appMenu(event: Mouse, app: DeskApp) {
  openMenu(event, [
    ...(app.web
      ? []
      : [
          { label: 'Open in phone view', Icon: MonitorSmartphone, onPress: () => openApp(app, 'screen') },
          { label: 'Open in desktop view', Icon: AppWindow, onPress: () => openApp(app, 'desktop') },
        ]),
    ...(may('edit') ? [{ label: 'Open on the phone itself', Icon: Smartphone, onPress: () => openApp(app, 'phone') }] : []),
  ]);
}

/** Where they go: as many columns as fit, sharing the width evenly. */
export function Grid({ children }: { children: ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

export function Tiles({ apps, onOpen }: { apps: DeskApp[]; onOpen?: () => void }) {
  return apps.map((app) => (
    <Tile
      key={app.app}
      name={app.name}
      onPress={() => {
        onOpen?.();
        openApp(app);
      }}
      onMenu={(event) => appMenu(event, app)}
    >
      <AppIcon app={app} size={46} />
    </Tile>
  ));
}

/** One tile for several apps, showing the first few. */
export function GroupTile({ of, those, onPress }: { of: Group; those: Those; onPress: () => void }) {
  return (
    <Tile name={of.name} onPress={onPress}>
      <View style={styles.several}>{those(of.apps.slice(0, 4)).map((app) => <AppIcon key={app.app} app={app} size={21} />)}</View>
    </Tile>
  );
}

export function Pinned({ items, those, onFolder }: { items: DeskApps['pinned']; those: Those; onFolder: (folder: Group) => void }) {
  return items.map((item) => (typeof item === 'string' ? <Tiles key={item} apps={those([item])} /> : <GroupTile key={item.folder} of={item} those={those} onPress={() => onFolder(item)} />));
}

/** What's in one, over the window. */
export function Inside({ of, those, onClose }: { of: Group | null; those: Those; onClose: () => void }) {
  return (
    <Sheet visible={of !== null} onClose={onClose} title={of?.name}>
      <View style={styles.inside}>
        <Grid>{of ? <Tiles apps={those(of.apps)} onOpen={onClose} /> : null}</Grid>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', justifyItems: 'center', gap: 4 } as object,
  inside: { paddingHorizontal: 14 },
  several: { width: 48, height: 48, flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignContent: 'center', justifyContent: 'center' },
});
