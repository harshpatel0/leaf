import { Pause, Play } from 'lucide-react-native';
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MiniIcon, openShortcut, toggleFolder, useMembers } from '@/components/tiles/ShelfTiles';
import { PageId } from '@/consts/pages';
import { useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';
import { useLiveStore } from '@/data/liveStore';
import { shortcutKey, usePinnedStore, type PinnedFolder, type ShortcutRef } from '@/data/pinnedStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { folderKey, useShelfStore } from '@/data/shelfUiStore';
import { DEFAULT_TILE_SETTINGS, useTilesStore } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';
import { useAppUsageMinutes } from '@/data/usageStore';
import type { DragSource } from '@/drag/dragStore';
import { useAppActions } from '@/hooks/useAppActions';
import { useNow } from '@/hooks/useNow';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { ROOM_FOR_TEXT, type TileSize } from '@/interface/metro/grid';
import { iconColourSource } from '@/interface/metro/iconColour';
import { useMetroStore } from '@/interface/metro/store';
import { iconFace, MovableTile, pictureFace, textFace, TileFrame, type TileFace } from '@/interface/metro/Tile';
import { useAppFeed } from '@/interface/metro/tileFeed';
import { mediaCommand, openNotification, type NativeLiveNotification, type NativeMediaSession } from '@/native/notifications';
import { touchCard } from '@/root/cardActivity';
import { cardTitle, WIDGETS } from '@/root/registry';
import { formatDurationMinutes } from '@/utils/formatDuration';
import { haptics } from '@/utils/haptics';

/** Each kind of thing on the start grid, as a Metro tile. */

/** Where a tile goes: the size it is, in px. */
export interface TileBox {
  size: TileSize;
  width: number;
  height: number;
}

interface Place {
  source: DragSource;
  targetId: string;
}

const useStyleOf = (key: string) => useTilesStore((state) => (state.tileSettings[key] ?? DEFAULT_TILE_SETTINGS).style);

/** A notification's progress as 0-1, or null when it has none. */
export function fractionOf(item: NativeLiveNotification): number | null {
  const max = item.progressMax ?? 0;
  return !item.progressIndeterminate && item.progress !== null && max > 0 ? item.progress / max : null;
}

/** An app: its icon and count, turning over to its notifications, and its artwork while it's playing. */
export const AppLiveTile = memo(function AppLiveTile({ app, source, targetId, ...box }: { app: InstalledApp } & Place & TileBox) {
  const { packageName, label } = app;
  const iconUri = useResolvedAppIcon(packageName, app.iconUri);
  const style = useStyleOf(packageName);
  const feed = useAppFeed(packageName);
  const showContent = useMetroStore((state) => state.showContent);
  const usage = formatDurationMinutes(useAppUsageMinutes(packageName));
  const playing = useLiveStore((state) => state.media.find((m) => m.packageName === packageName && m.state === 'playing') ?? null);
  const progress = useLiveStore((state) => {
    const item = state.live.find((n) => n.packageName === packageName && fractionOf(n) !== null);
    return item ? fractionOf(item) : null;
  });
  const { launchApp } = useAppActions(packageName);

  const faces = useMemo(() => {
    const list: TileFace[] = [iconFace({ label, iconUri, caption: usage || undefined, badge: feed.count })];
    if (playing?.artUri) list.push(pictureFace({ key: 'art', uri: playing.artUri, title: playing.title, text: playing.artist }));
    // The smallest have no room for words: the count says it.
    if (showContent && box.width >= ROOM_FOR_TEXT) {
      if (playing && !playing.artUri) list.push(textFace({ key: 'playing', title: playing.title, text: playing.artist ?? '', from: label }));
      const notes = feed.notes.map((note, i) => textFace({ key: `note${i}`, title: note.title, text: note.text, from: label, badge: feed.count }));
      // News goes first after the icon, so a new arrival (which turns to face 1) lands on it.
      list.splice(1, 0, ...notes);
    }
    return list;
  }, [label, iconUri, usage, feed, playing, showContent, box.width]);

  return (
    <MovableTile
      {...box}
      tileKey={packageName}
      packageName={packageName}
      colourUri={iconColourSource(iconUri, app.iconUri)}
      label={label}
      iconUri={iconUri}
      source={source}
      targetId={targetId}
      tileStyle={style}
      faces={faces}
      freshKey={feed.arrived}
      progress={progress}
      onPress={(view) => launchApp(view, iconUri)}
    />
  );
});

/** One of an app's shortcuts. */
export const ShortcutLiveTile = memo(function ShortcutLiveTile({ shortcut, source, targetId, ...box }: { shortcut: ShortcutRef } & Place & TileBox) {
  const app = useInstalledAppsStore((state) => state.apps.find((a) => a.packageName === shortcut.packageName));
  const appIcon = useResolvedAppIcon(shortcut.packageName, app?.iconUri ?? null);
  const key = shortcutKey(shortcut.packageName, shortcut.shortcutId);
  const icon = shortcut.iconUri ?? appIcon;
  const style = useStyleOf(key);
  return (
    <MovableTile
      {...box}
      tileKey={key}
      colourUri={iconColourSource(icon, app?.iconUri ?? null)}
      label={shortcut.label}
      iconUri={icon}
      source={source}
      targetId={targetId}
      tileStyle={style}
      faces={[iconFace({ label: shortcut.label, iconUri: icon })]}
      onPress={() => openShortcut(shortcut, app?.label)}
    />
  );
});

/** A folder: its apps' icons in a little grid. Tap and they spring out over it, or open onto the grid (Settings → Opening folders). */
export function FolderLiveTile({ folder, source, ...box }: { folder: PinnedFolder; source: DragSource } & TileBox) {
  const key = folderKey(folder.id);
  const members = useMembers(folder.packageNames);
  const style = useStyleOf(key);
  const bubbles = useUiStore((state) => state.folderOpen === 'bubbles');
  const [across, rows] = { small: [2, 2], wide: [4, 1], medium: [3, 2], large: [6, 2] }[box.size];
  const gap = box.size === 'small' ? 4 : 8;
  const icon = Math.min((box.width - 20 - (across - 1) * gap) / across, (box.height - 32 - (rows - 1) * gap) / rows);
  const art = (
    <View style={[styles.folder, { width: across * icon + (across - 1) * gap, gap }]}>
      {members.slice(0, across * rows).map((member) => (
        <MiniIcon key={member.key} member={member} size={Math.floor(icon)} />
      ))}
    </View>
  );
  return (
    <MovableTile
      {...box}
      tileKey={key}
      label={folder.name}
      iconUri={null}
      source={source}
      targetId={key}
      tileStyle={style}
      faces={[iconFace({ label: folder.name, iconUri: null, art })]}
      onPress={(view) => {
        if (!bubbles) return toggleFolder(folder.id, members.length);
        haptics.step();
        view?.measureInWindow((x, y, w, h) => useShelfStore.setState({ burst: { folderId: folder.id, x, y, w, h } }));
      }}
    />
  );
}

/** A Root card pinned to Tiles: its title and what it has to say. Tap to go to it; hold to unpin. */
export function CardLiveTile({ card, ...box }: { card: RootCard } & TileBox) {
  // Summaries read the clock ("lands 14:20", "3m left"): redraw each minute.
  useNow();
  const def = WIDGETS[card.type];
  const title = cardTitle(card);
  return (
    <TileFrame
      {...box}
      tileKey={`card:${card.type}`}
      tileStyle="quiet"
      faces={[textFace({ key: 'summary', title: title === def.name ? '' : title, text: def.summary(card), from: def.name })]}
      onPress={() => {
        touchCard(card.id);
        useRootStore.getState().setFocusCard(card.id);
        useUiStore.getState().setCurrentPage(PageId.Root);
      }}
      onLongPress={() => {
        haptics.grow();
        usePinnedStore.getState().unpinTarget({ kind: 'card', cardId: card.id });
      }}
    />
  );
}

/** Something happening now (a ride, a download). Tap for its app. */
export function NowLiveTile({ item, ...box }: { item: NativeLiveNotification } & TileBox) {
  return (
    <TileFrame
      {...box}
      tileKey={`live:${item.packageName}`}
      tileStyle="marker"
      faces={[textFace({ key: 'now', title: item.title ?? '', text: item.text ?? '', from: item.appLabel })]}
      progress={fractionOf(item)}
      onPress={() => void openNotification(item.key)}
    />
  );
}

/** What's playing, for a pinned Media card: the artwork, wall to wall, with play / pause. */
export function MediaLiveTile({ session, cardId, ...box }: { session: NativeMediaSession; cardId: string } & TileBox) {
  const playing = session.state === 'playing' || session.state === 'buffering';
  const Icon = playing ? Pause : Play;
  const face = session.artUri
    ? pictureFace({ key: 'art', uri: session.artUri, title: session.title, text: session.artist })
    : textFace({ key: 'playing', title: session.title, text: session.artist ?? '', from: session.appLabel });
  return (
    <View>
      <TileFrame
        {...box}
        tileKey="card:media"
        tileStyle="quiet"
        faces={[face]}
        onPress={() => void mediaCommand(session.key, 'open')}
        onLongPress={() => {
          haptics.grow();
          usePinnedStore.getState().unpinTarget({ kind: 'card', cardId });
        }}
      />
      <Pressable
        accessibilityLabel={playing ? 'Pause' : 'Play'}
        style={styles.play}
        onPress={() => {
          haptics.step();
          void mediaCommand(session.key, 'toggle');
        }}
      >
        <Icon size={24} color="#FFFFFF" fill="#FFFFFF" strokeWidth={0} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  folder: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  play: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
});
