import { Image } from 'expo-image';
import { useNavigation } from 'expo-router';
import { FolderOpen, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';

import { fixed } from '@/consts/fixed';
import { PageId } from '@/consts/pages';
import { useAppSheetStore } from '@/data/appSheetStore';
import { useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';
import { isShortcutKey, shortcutKey, usePinnedStore, useShortcutRefsStore, type PinnedFolder, type ShortcutRef } from '@/data/pinnedStore';
import { folderKey, useShelfStore } from '@/data/shelfUiStore';
import { placeShortcut, removeShortcutTile } from '@/data/shortcutTiles';
import { DEFAULT_TILE_SETTINGS, useTilesStore, type TileStyle } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';
import { registerDropTarget, useDragStore, type DragSource } from '@/drag/dragStore';
import { useAppDragGesture } from '@/drag/useAppDragGesture';
import { useAppActions } from '@/hooks/useAppActions';
import { useBounceStyle } from '@/launch/bounce';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { launchShortcut } from '@/native/shortcuts';
import { AppTile } from '@/ui/AppTile';
import { Sheet } from '@/ui/Sheet';
import { Portal } from '@/ui/Portal';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** Sizing shared with the grid's app tiles. */
interface CellSize {
  /** Cell width, padding included. */
  cell: number;
  pad: number;
  /** The tile's own height. */
  tileHeight: number;
}


/** Tile-style key for a folder (tile settings are keyed by app, shortcut, or folder) - its member key. */
export const folderStyleKey = folderKey;

/** A folder or drawer member: an installed app, or a shortcut tile. */
type Member = { kind: 'app'; key: string; app: InstalledApp } | { kind: 'shortcut'; key: string; ref: ShortcutRef };

function useMembers(keys: string[]): Member[] {
  const apps = useInstalledAppsStore((state) => state.apps);
  const refs = useShortcutRefsStore((state) => state.refs);
  return keys.flatMap((key): Member[] => {
    if (isShortcutKey(key)) {
      const ref = refs[key];
      return ref ? [{ kind: 'shortcut', key, ref }] : [];
    }
    const app = apps.find((a) => a.packageName === key);
    return app ? [{ kind: 'app', key, app }] : [];
  });
}

/** Goes straight there; if the app has dropped the shortcut, offers to unpin it. */
function openShortcut(ref: ShortcutRef, appLabel: string | undefined) {
  haptics.step();
  void launchShortcut(ref.packageName, ref.shortcutId)
    .then((ok) => {
      if (ok === false) throw new Error('gone');
    })
    .catch(() =>
      Alert.alert('Shortcut unavailable', `${appLabel ?? 'The app'} no longer offers “${ref.label}”.`, [
        { text: 'Keep', style: 'cancel' },
        { text: 'Unpin', style: 'destructive', onPress: () => removeShortcutTile(ref) },
      ]),
    );
}

/** The same long-press sheet as an app's: look, drawer, folder, unpin, info. */
function openShortcutSheet(ref: ShortcutRef) {
  haptics.grow();
  useAppSheetStore.getState().open({
    packageName: ref.packageName,
    label: ref.label,
    shortcut: { shortcutId: ref.shortcutId, iconUri: ref.iconUri },
  });
}

// --- Shortcut tiles ---

/** Where a tile sits for drag and drop: where it came from, and its drop-target id. */
interface DragPlace {
  source: DragSource;
  /** `pinned:<key>` on the shelf, `cell:<drawer>:<key>` in a drawer, `folder:<id>` for a folder. */
  targetId: string;
}

/**
 * One of an app's shortcuts as its own tile (a Wallet card, a chat, a new
 * tab): the shortcut's icon and name, the app underneath, in its own tile
 * style. Tap to go straight there; hold for the same sheet an app has, and
 * keep holding to drag it along the shelf, into a folder, or into a drawer.
 */
export function ShortcutTile({ shortcut, cell, pad, tileHeight, source, targetId }: { shortcut: ShortcutRef } & CellSize & DragPlace) {
  const colors = useColors();
  const app = useInstalledAppsStore((state) => state.apps.find((a) => a.packageName === shortcut.packageName));
  const appIcon = useResolvedAppIcon(shortcut.packageName, app?.iconUri ?? null);
  const key = shortcutKey(shortcut.packageName, shortcut.shortcutId);
  const style = useTilesStore((state) => (state.tileSettings[key] ?? DEFAULT_TILE_SETTINGS).style);
  const known = useShortcutRefsStore((state) => !!state.refs[key]);
  const icon = shortcut.iconUri ?? appIcon;
  const width = cell - 2 * pad;
  const gesture = useAppDragGesture({ pkg: key, label: shortcut.label, iconUri: icon, source, width, height: tileHeight, inset: pad });
  const lifted = useDragStore((state) => state.drag?.pkg === key);
  const targeted = useDragStore((state) => state.hover === targetId && state.drag?.pkg !== key);
  const bounceStyle = useBounceStyle(`app:${key}`);
  const setView = useCallback((view: View | null) => registerDropTarget(targetId, view, 1), [targetId]);

  // Pinned before shortcuts were remembered: remember it now (moving it needs its name and icon).
  useEffect(() => {
    if (!known) useShortcutRefsStore.getState().remember(shortcut);
  }, [known, shortcut]);

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View ref={setView} collapsable={false} style={[{ width: cell, padding: pad }, lifted && styles.lifted, bounceStyle]}>
        <AppTile
          label={shortcut.label}
          iconUri={icon}
          caption={app?.label}
          size={tileHeight}
          tileStyle={style}
          seed={key}
          onPress={() => openShortcut(shortcut, app?.label)}
        />
        {targeted ? <View pointerEvents="none" style={[styles.dropTarget, { top: pad - 2, left: pad - 2, right: pad - 2, bottom: pad - 2, borderColor: colors.accent }]} /> : null}
      </Animated.View>
    </GestureDetector>
  );
}

// --- Folders ---

/**
 * A folder on the shelf: a box of its own - accent-edged (or in its tile
 * style), with up to four of its apps' and shortcuts' icons in a little grid
 * and its name underneath. Tap: its tiles open out beside it (or spring out above it, in Settings). Hold: rename it,
 * restyle it, take things out, or break it up.
 */
export function FolderTile({ folder, cell, pad, tileHeight, source }: { folder: PinnedFolder } & CellSize & { source: DragSource }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const members = useMembers(folder.packageNames);
  const style = useTilesStore((state) => (state.tileSettings[folderStyleKey(folder.id)] ?? DEFAULT_TILE_SETTINGS).style);
  const open = useShelfStore((state) => state.openFolderId === folder.id);
  const onAccent = style === 'marker';
  const key = folderKey(folder.id);
  // Hold: the folder editor; keep holding and move: drag it along the shelf.
  const gesture = useAppDragGesture({ pkg: key, label: folder.name, iconUri: null, source, width: cell - 2 * pad, height: tileHeight, inset: pad });
  const lifted = useDragStore((state) => state.drag?.pkg === key);
  // Something dragged over it goes inside.
  const targeted = useDragStore((state) => state.hover === key && state.drag?.pkg !== key);
  const bounceStyle = useBounceStyle(`app:${key}`);
  const boxRef = useRef<View | null>(null);
  const bubbles = useUiStore((state) => state.folderOpen === 'bubbles');
  const setView = useCallback(
    (view: View | null) => {
      boxRef.current = view;
      registerDropTarget(key, view, 1);
    },
    [key],
  );

  // Inline: its tiles open out beside it. Bubbles: they spring out above it.
  const spring = () => {
    if (!bubbles) {
      toggleFolder(folder.id, folder.packageNames.length);
      return;
    }
    haptics.step();
    boxRef.current?.measureInWindow((x, y, w, h) => {
      useShelfStore.setState({ burst: { folderId: folder.id, x, y, w, h } });
    });
  };

  return (
    <GestureDetector gesture={gesture}>
    <Animated.View ref={setView} collapsable={false} style={[{ width: cell, padding: pad }, lifted && styles.lifted, bounceStyle]}>
      <PressableSurface
        material={onAccent ? 'accent' : 'tile'}
        color={style === 'highlight' ? colors.tileBright : undefined}
        radius={16}
        onPress={spring}
        style={[
          styles.folderBox,
          {
            height: tileHeight,
            borderColor: onAccent ? colors.accentInk + '55' : open || targeted ? colors.accent : colors.accent + '66',
            borderWidth: targeted ? 2.5 : 1.5,
          },
        ]}
      >
        <View style={styles.folderGrid}>
          {members.slice(0, 4).map((member) => (
            <MiniIcon key={member.key} member={member} />
          ))}
        </View>
        <Text style={[styles.folderName, { color: onAccent ? colors.accentInk : colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
          {folder.name}
        </Text>
      </PressableSurface>
    </Animated.View>
    </GestureDetector>
  );
}

function MiniIcon({ member }: { member: Member }) {
  const packageName = member.kind === 'app' ? member.app.packageName : member.ref.packageName;
  const appIcon = useInstalledAppsStore((state) => state.apps.find((a) => a.packageName === packageName)?.iconUri ?? null);
  const resolved = useResolvedAppIcon(packageName, appIcon);
  const icon = member.kind === 'shortcut' ? (member.ref.iconUri ?? resolved) : resolved;
  return icon ? <Image source={{ uri: icon }} style={styles.miniIcon} contentFit="contain" transition={0} /> : <View style={styles.miniIcon} />;
}

// --- Opening a folder: its tiles slide in beside it, pushing the rest of the shelf along ---

/** Each member pops in this long after the one before; the haptics follow the same beat. */
export const MEMBER_STAGGER_MS = 60;
/** The first click lands as the first tile is visibly on its way in. */
const FIRST_CLICK_MS = 90;
const MAX_CLICKS = 3;

/** Opens the folder inline (or folds it back). Rich-haptic phones feel a faint pop per tile as it lands; others one soft pulse. */
export function toggleFolder(folderId: string, count: number): void {
  const opening = useShelfStore.getState().openFolderId !== folderId;
  useShelfStore.setState({ openFolderId: opening ? folderId : null });
  if (!opening) {
    haptics.stop();
    haptics.step();
    return;
  }
  haptics.expand(Math.min(MAX_CLICKS, count), MEMBER_STAGGER_MS, FIRST_CLICK_MS);
}

/** Mounted once (on Tiles): keeps the open folder honest, and hosts the folder editor. */
export function ShelfOverlays() {
  const openFolderId = useShelfStore((state) => state.openFolderId);
  const editing = useShelfStore((state) => state.editing);
  const count = usePinnedStore((state) => {
    const folder = state.items.find((i) => i.kind === 'folder' && i.id === openFolderId) as PinnedFolder | undefined;
    return folder?.packageNames.length ?? 0;
  });

  // Emptied or broken up: nothing left to show.
  useEffect(() => {
    if (openFolderId && count === 0) useShelfStore.setState({ openFolderId: null });
  }, [openFolderId, count]);

  const navigation = useNavigation();
  // Back (unless another screen covers home) folds it away; so does leaving the Tiles page (it only opens temporarily).
  useEffect(() => {
    if (!openFolderId) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      useShelfStore.setState({ openFolderId: null });
      return true;
    });
    const unsub = useUiStore.subscribe((state, prev) => {
      if (state.nearPage !== prev.nearPage && state.nearPage !== PageId.Tiles) useShelfStore.setState({ openFolderId: null });
    });
    return () => {
      sub.remove();
      unsub();
    };
  }, [openFolderId, navigation]);

  const burst = useShelfStore((state) => state.burst);
  return (
    <>
      {burst ? <FolderBurst key={burst.folderId} {...burst} /> : null}
      <FolderEditor folderId={editing} onClose={() => useShelfStore.setState({ editing: null })} />
    </>
  );
}


// --- The burst: a folder's apps springing out above it ---

const BURST_ICON = 52;
const BURST_CELL = 76;
const BURST_PER_ROW = 4;
const BURST_GAP = 14;
/** Each app leaves a moment after the one before. */
const BURST_STAGGER_MS = 28;
const BURST_CLOSE_MS = 160;

function clearBurst() {
  useShelfStore.setState({ burst: null });
}

function FolderBurst({ folderId, x, y, w, h }: { folderId: string; x: number; y: number; w: number; h: number }) {
  const folder = usePinnedStore((state) => state.items.find((i) => i.kind === 'folder' && i.id === folderId)) as PinnedFolder | undefined;
  const members = useMembers(folder?.packageNames ?? []);
  const { width: screenW } = useWindowDimensions();
  const [closing, setClosing] = useState(false);
  const dim = useSharedValue(0);

  useEffect(() => {
    dim.value = withTiming(1, { duration: 180 });
  }, [dim]);

  const close = () => {
    if (closing) return;
    setClosing(true);
    dim.value = withTiming(0, { duration: BURST_CLOSE_MS });
  };

  // A timer, not the animation's callback: opening an app closes this just as Leaf goes to the background, where the
  // callback can be lost - leaving an invisible layer over everything, taking every touch.
  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(clearBurst, BURST_CLOSE_MS + 20);
    return () => clearTimeout(timer);
  }, [closing]);

  // Back folds them in again.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  });

  // Emptied (its last app taken out): nothing left to show.
  useEffect(() => {
    if (!folder || members.length === 0) clearBurst();
  }, [folder, members.length]);

  // Rows of up to four, stacked upward from just above the folder, centred on it (kept on screen).
  const originX = x + w / 2;
  const originY = y + h / 2;
  const positions = members.map((_, i) => {
    const row = Math.floor(i / BURST_PER_ROW);
    const inRow = Math.min(BURST_PER_ROW, members.length - row * BURST_PER_ROW);
    const rowWidth = inRow * BURST_CELL;
    const left = Math.max(12, Math.min(screenW - 12 - rowWidth, originX - rowWidth / 2));
    const col = i % BURST_PER_ROW;
    return {
      cx: left + col * BURST_CELL + BURST_CELL / 2,
      // The first row sits closest to the folder.
      cy: y - BURST_GAP - (row + 0.5) * (BURST_CELL + 8),
    };
  });

  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));

  return (
    <Portal>
      <View style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.burstDim, dimStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        </Animated.View>
        {members.map((member, i) => (
          <BurstMember
            key={member.key}
            member={member}
            folderId={folderId}
            index={i}
            count={members.length}
            from={{ x: originX, y: originY }}
            to={{ x: positions[i].cx, y: positions[i].cy }}
            closing={closing}
            onDone={close}
          />
        ))}
      </View>
    </Portal>
  );
}

function BurstMember({
  member,
  folderId,
  index,
  count,
  from,
  to,
  closing,
  onDone,
}: {
  member: Member;
  folderId: string;
  index: number;
  count: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  closing: boolean;
  onDone: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const packageName = member.kind === 'app' ? member.app.packageName : member.ref.packageName;
  const appInfo = useInstalledAppsStore((state) => state.apps.find((a) => a.packageName === packageName));
  const resolved = useResolvedAppIcon(packageName, appInfo?.iconUri ?? null);
  const icon = member.kind === 'shortcut' ? (member.ref.iconUri ?? resolved) : resolved;
  const label = member.kind === 'app' ? member.app.label : member.ref.label;
  const { launchApp } = useAppActions(packageName);
  const viewRef = useRef<View>(null);
  const p = useSharedValue(0);

  useEffect(() => {
    if (closing) {
      // Back in, last out first in.
      p.value = withDelay((count - 1 - index) * 14, withTiming(0, { duration: 150, easing: Easing.in(Easing.quad) }));
    } else {
      // Spat out: a quick springy pop, each a beat after the last.
      p.value = withDelay(index * BURST_STAGGER_MS, withSpring(1, { damping: 13, stiffness: 210, mass: 0.7 }));
    }
  }, [closing, index, count, p]);

  const style = useAnimatedStyle(() => {
    const t = p.value;
    return {
      opacity: Math.min(1, t * 2),
      transform: [
        { translateX: (1 - t) * (from.x - to.x) },
        { translateY: (1 - t) * (from.y - to.y) },
        { scale: 0.35 + 0.65 * t },
      ],
    };
  });

  const open = () => {
    if (member.kind === 'shortcut') openShortcut(member.ref, appInfo?.label);
    else {
      haptics.step();
      launchApp(viewRef.current, icon);
    }
    onDone();
  };

  // Hold: take it out of the folder (back onto the shelf), unpin it, or its full sheet.
  const options = () => {
    haptics.grow();
    const pinned = usePinnedStore.getState();
    Alert.alert(
      label,
      member.kind === 'shortcut' ? `A shortcut into ${appInfo?.label ?? 'an app'}` : undefined,
      [
        {
          text: 'More…',
          onPress: () => {
            onDone();
            if (member.kind === 'shortcut') openShortcutSheet(member.ref);
            else useAppSheetStore.getState().open({ packageName, label });
          },
        },
        {
          text: 'Remove from folder',
          onPress: () => {
            if (member.kind === 'shortcut') placeShortcut(member.ref, { kind: 'shelf' });
            else pinned.removeFromFolder(folderId, packageName);
          },
        },
        {
          text: 'Unpin',
          style: 'destructive',
          onPress: () => {
            if (member.kind === 'shortcut') removeShortcutTile(member.ref);
            else pinned.unpinTarget({ kind: 'app', packageName });
          },
        },
      ],
      { cancelable: true },
    );
  };

  return (
    <Animated.View
      style={[styles.burstApp, { left: to.x - BURST_CELL / 2, top: to.y - (BURST_CELL + 8) / 2, width: BURST_CELL }, style]}
    >
      <Pressable onPress={open} onLongPress={fixed.on ? undefined : options} delayLongPress={350} style={styles.burstPress}>
        <View ref={viewRef} collapsable={false}>
          <Surface material="card" radius={18} style={styles.burstIconBox}>
            {icon ? <Image source={{ uri: icon }} style={styles.burstIcon} contentFit="contain" transition={0} /> : null}
          </Surface>
        </View>
        <Text style={[styles.burstLabel, { color: colors.onPage, fontFamily: fonts.medium }]} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

// --- Editing a folder ---

const STYLE_OPTIONS: { value: TileStyle; label: string }[] = [
  { value: 'classic', label: 'Classic' },
  { value: 'highlight', label: 'Highlight' },
  { value: 'marker', label: 'Marker' },
];

function FolderEditor({ folderId, onClose }: { folderId: string | null; onClose: () => void }) {
  const folder = usePinnedStore((state) => state.items.find((i) => i.kind === 'folder' && i.id === folderId)) as PinnedFolder | undefined;
  const members = useMembers(folder?.packageNames ?? []);
  const style = useTilesStore((state) => (folderId ? (state.tileSettings[folderStyleKey(folderId)] ?? DEFAULT_TILE_SETTINGS).style : 'classic'));
  const colors = useColors();
  const fonts = useFontFamily();
  const [name, setName] = useState(folder?.name ?? '');
  const [shownId, setShownId] = useState(folderId);
  if (folderId !== shownId) {
    setShownId(folderId);
    if (folder) setName(folder.name);
  }
  const store = usePinnedStore.getState();
  const saveName = () => {
    if (folder && name.trim() && name.trim() !== folder.name) store.renameFolder(folder.id, name.trim());
  };

  return (
    <Sheet
      visible={!!folder}
      onClose={() => {
        saveName();
        onClose();
      }}
      title="Folder"
    >
      {folder ? (
        <ScrollView style={styles.editorScroll} contentContainerStyle={styles.editor} keyboardShouldPersistTaps="handled">
          <Surface material="inset" radius={20} style={styles.nameBox}>
            <FolderOpen size={18} color={colors.accent} />
            <TextInput
              value={name}
              onChangeText={setName}
              onBlur={saveName}
              onSubmitEditing={saveName}
              returnKeyType="done"
              placeholder="Folder name"
              placeholderTextColor={colors.textFaint}
              style={[styles.nameInput, { color: colors.text, fontFamily: fonts.semibold }]}
            />
          </Surface>

          {/* Its look, like any tile's. */}
          <View style={styles.styleRow}>
            {STYLE_OPTIONS.map((option) => {
              const selected = style === option.value;
              return (
                <Pressable
                  key={option.value}
                  style={styles.styleOption}
                  onPress={() => useTilesStore.getState().setTileStyle(folderStyleKey(folder.id), option.value)}
                >
                  <View
                    style={[
                      styles.stylePreview,
                      {
                        backgroundColor: option.value === 'marker' ? colors.accent : option.value === 'highlight' ? colors.tileBright : colors.tile,
                        borderColor: selected ? colors.text : 'transparent',
                      },
                    ]}
                  />
                  <Text style={[styles.styleLabel, { color: selected ? colors.text : colors.textMuted, fontFamily: fonts.medium }]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.editorHint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            Add apps and shortcuts from their long-press sheet (Folder). Taking one out puts it back on the shelf.
          </Text>
          {members.map((member) => {
            const packageName = member.kind === 'app' ? member.app.packageName : member.ref.packageName;
            return (
              <View key={member.key} style={[styles.memberRow, { borderTopColor: colors.border }]}>
                <MiniIcon member={member} />
                <Text style={[styles.memberLabel, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
                  {member.kind === 'app' ? member.app.label : member.ref.label}
                </Text>
                <Pressable
                  hitSlop={10}
                  onPress={() => {
                    if (member.kind === 'shortcut') placeShortcut(member.ref, { kind: 'shelf' });
                    else store.removeFromFolder(folder.id, packageName);
                  }}
                >
                  <X size={18} color={colors.textMuted} />
                </Pressable>
              </View>
            );
          })}
          <PressableSurface
            material="inset"
            radius={18}
            style={styles.ungroup}
            onPress={() => {
              store.ungroupFolder(folder.id);
              onClose();
            }}
          >
            <Text style={[styles.ungroupLabel, { color: colors.text, fontFamily: fonts.medium }]}>Ungroup - put them back on the shelf</Text>
          </PressableSurface>
        </ScrollView>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  lifted: {
    opacity: 0.3,
  },
  dropTarget: {
    position: 'absolute',
    borderRadius: 16,
    borderWidth: 2,
  },
  folderBox: {
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 6,
  },
  folderGrid: {
    width: 44,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  miniIcon: {
    width: 20,
    height: 20,
  },
  folderName: {
    fontSize: 10.5,
    textAlign: 'center',
  },
  burstDim: {
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  burstApp: {
    position: 'absolute',
    alignItems: 'center',
  },
  burstPress: {
    alignItems: 'center',
    gap: 6,
  },
  burstIconBox: {
    width: BURST_ICON + 12,
    height: BURST_ICON + 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  burstIcon: {
    width: BURST_ICON - 8,
    height: BURST_ICON - 8,
  },
  burstLabel: {
    fontSize: 11,
    maxWidth: BURST_CELL - 4,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 4,
  },
  editorScroll: {
    flexShrink: 1,
  },
  editor: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    gap: 10,
  },
  nameBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 50,
    paddingHorizontal: 16,
  },
  nameInput: {
    flex: 1,
    fontSize: 17,
    paddingVertical: 0,
  },
  styleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  styleOption: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  stylePreview: {
    width: '100%',
    height: 44,
    borderRadius: 14,
    borderWidth: 2,
  },
  styleLabel: {
    fontSize: 12,
  },
  editorHint: {
    fontSize: 12,
    lineHeight: 17,
    paddingHorizontal: 4,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  memberLabel: {
    flex: 1,
    fontSize: 15,
  },
  ungroup: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  ungroupLabel: {
    fontSize: 14,
  },
});
