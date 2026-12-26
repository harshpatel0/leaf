import { AppWindow, MonitorSmartphone, PictureInPicture2, Smartphone, X } from 'lucide-react-native';
import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useUiStore } from '@/data/uiStore';
import type { DeskApp, DeskApps } from '@/desk/format';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

import { Portal } from '../../../shims/Portal';
import { may } from '../../link/link';
import { IconButton } from '../../parts/IconButton';
import { openMenu } from '../../parts/Menu';
import { EASE, MS, still } from '../../parts/motion';
import { elementOf, mouse, pressed, useKeys, type Mouse } from '../../parts/mouse';
import { Title } from '../../parts/Words';

import { AppIcon, Tile } from './AppTile';
import { onlyApps, openApp } from './store';

/** A folder or a drawer. */
export interface Group {
  id: string;
  name: string;
  apps: string[];
}

type Those = (names: string[]) => DeskApp[];

function appMenu(event: Mouse, app: DeskApp) {
  openMenu(event, [
    ...(app.web
      ? []
      : [
          { label: 'Open in its own window', Icon: PictureInPicture2, onPress: () => openApp(app, 'window') },
          ...(onlyApps
            ? []
            : [
                { label: 'Open in phone view', Icon: MonitorSmartphone, onPress: () => openApp(app, 'screen') },
                { label: 'Open in desktop view', Icon: AppWindow, onPress: () => openApp(app, 'desktop') },
              ]),
        ]),
    ...(may('edit') ? [{ label: 'Open on the phone itself', Icon: Smartphone, onPress: () => openApp(app, 'phone') }] : []),
  ]);
}

/** Where they go: as many columns as fit, sharing the width evenly. */
export function Grid({ children }: { children: ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

export function Tiles({ apps }: { apps: DeskApp[] }) {
  return apps.map((app) => (
    <Tile
      key={app.app}
      name={app.name}
      onPress={() => openApp(app)}
      onMenu={(event) => appMenu(event, app)}
    >
      <AppIcon app={app} size={46} />
    </Tile>
  ));
}

/** One tile for several apps, showing the first few. */
function GroupTile({ of, those, onPress }: { of: Group; those: Those; onPress: (event: Mouse) => void }) {
  return (
    <Tile name={of.name} onPress={onPress}>
      <View style={styles.several}>{those(of.apps.slice(0, 4)).map((app) => <AppIcon key={app.app} app={app} size={21} />)}</View>
    </Tile>
  );
}

/** Pinned tiles as Tiles has them, then any drawers. */
export const shelfOf = (pinned: DeskApps['pinned'], drawers: DeskApps['drawers'] = []): (string | Group)[] => [
  ...pinned.map((item) => (typeof item === 'string' ? item : { id: `folder ${item.folder}`, name: item.name, apps: item.apps })),
  ...drawers.map(({ id, name, apps }) => ({ id: `drawer ${id}`, name, apps })),
];

/** Apps and folders. A folder opens the way it does on the phone, by the setting there: in place of them all, beside itself, or springing out of it. */
export function Shelf({ items, those }: { items: (string | Group)[]; those: Those }) {
  const way = useUiStore((state) => state.folderOpen);
  const [open, setOpen] = useState<{ id: string; at: DOMRect } | null>(null);
  const shown = items.find((item): item is Group => typeof item !== 'string' && item.id === open?.id);
  const close = () => setOpen(null);
  useKeys((event) => {
    if (event.key !== 'Escape') return false;
    close();
    return true;
  }, shown !== undefined);

  if (shown && way === 'full') return <Filled of={shown} those={those} onClose={close} />;
  return (
    <>
      <Grid>
        {items.map((item) =>
          typeof item === 'string' ? (
            <Tiles key={item} apps={those([item])} />
          ) : (
            <Fragment key={item.id}>
              <GroupTile of={item} those={those} onPress={({ nativeEvent }) => setOpen(open?.id === item.id ? null : { id: item.id, at: tileOf(nativeEvent) })} />
              {shown === item && way === 'inline' ? those(item.apps).map((app, i) => <Pop key={app.app} after={i * 40}><Tiles apps={[app]} /></Pop>) : null}
            </Fragment>
          ),
        )}
      </Grid>
      {shown && open && way === 'bubbles' ? <Bubbles apps={those(shown.apps)} at={open.at} onClose={close} /> : null}
    </>
  );
}

const tileOf = ({ target }: MouseEvent): DOMRect => ((target as Element).closest('[role="button"]') ?? (target as Element)).getBoundingClientRect();

/** Comes in a moment after the one before. `by`: from this far off, in pixels. */
function Pop({ after, by, children }: { after: number; by?: { x: number; y: number }; children: ReactNode }) {
  const ref = useRef<View>(null);
  const [start] = useState({ after, by });
  useLayoutEffect(() => {
    if (still()) return;
    const { x, y } = start.by ?? { x: 0, y: 0 };
    elementOf(ref)?.animate([{ opacity: 0, transform: `translate(${x}px, ${y}px) scale(0.35)` }, {}], { duration: MS.usual, delay: start.after, easing: EASE, fill: 'backwards' });
  }, [start]);
  return <View ref={ref}>{children}</View>;
}

function Filled({ of, those, onClose }: { of: Group; those: Those; onClose: () => void }) {
  return (
    <View style={styles.filled}>
      <View style={styles.top}>
        <View style={styles.fill}>
          <Title>{of.name}</Title>
        </View>
        <IconButton Icon={X} label="Close the folder" onPress={onClose} />
      </View>
      <Grid>{those(of.apps).map((app, i) => <Pop key={app.app} after={Math.min(i, 8) * 25}><Tiles apps={[app]} /></Pop>)}</Grid>
    </View>
  );
}

const CELL = { width: 92, height: 104 };
const PER_ROW = 4;
/** From the edges of the window, and from the folder. */
const ROOM = 12;

/** Over the window, above the folder, or below it where there's no room. A folder with more than fits goes from the top and scrolls. */
function Bubbles({ apps, at, onClose }: { apps: DeskApp[]; at: DOMRect; onClose: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const across = Math.min(PER_ROW, apps.length);
  const [width, height] = [across * CELL.width, Math.min(Math.ceil(apps.length / PER_ROW) * CELL.height, window.innerHeight - 2 * ROOM)];
  const middle = { x: at.left + at.width / 2, y: at.top + at.height / 2 };
  const left = Math.max(ROOM, Math.min(window.innerWidth - ROOM - width, middle.x - width / 2));
  const above = at.top - ROOM - height;
  const top = above >= ROOM ? above : Math.max(ROOM, Math.min(at.bottom + ROOM, window.innerHeight - ROOM - height));
  return (
    <Portal>
      <Pressable accessibilityLabel="Close the folder" onPress={onClose} style={[StyleSheet.absoluteFill, styles.dim]} />
      <View style={[styles.bubbles, { left, top, width, maxHeight: height }]}>
        {apps.map((app, i) => (
          <Pop key={app.app} after={i * 28} by={{ x: middle.x - left - ((i % PER_ROW) + 0.5) * CELL.width, y: middle.y - top - (Math.floor(i / PER_ROW) + 0.5) * CELL.height }}>
            <View {...mouse({ onContextMenu: (event) => appMenu(event, app) })}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={app.name}
                onPress={pressed(() => {
                  onClose();
                  openApp(app);
                })}
                style={styles.bubble}
              >
                <Surface material="card" radius={18} style={styles.round}>
                  <AppIcon app={app} size={46} />
                </Surface>
                <Text numberOfLines={1} style={[styles.name, { color: colors.onPage, fontFamily: fonts.medium }]}>{app.name}</Text>
              </Pressable>
            </View>
          </Pop>
        ))}
      </View>
    </Portal>
  );
}

const styles = StyleSheet.create({
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', justifyItems: 'center', gap: 4 } as object,
  several: { width: 48, height: 48, flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignContent: 'center', justifyContent: 'center' },
  filled: { gap: 6 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fill: { flex: 1, minWidth: 0 },
  dim: { backgroundColor: '#000c', cursor: 'auto' } as object,
  bubbles: { position: 'absolute', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', overflow: 'auto' } as object,
  bubble: { ...CELL, alignItems: 'center', justifyContent: 'center', gap: 6 },
  round: { width: 66, height: 66, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 12, maxWidth: 86 },
});
