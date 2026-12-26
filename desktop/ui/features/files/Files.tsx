import { ClipboardPaste, CopyPlus, Eye, FolderOpen, FolderPlus, Pencil, RefreshCw, Scissors, SquareStack, Trash2, Upload } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

import { Portal } from '../../../shims/Portal';
import { needFast, useNeed } from '../../link/direct';
import { fast, may, tell, useLink } from '../../link/link';
import { Button } from '../../parts/Button';
import { Endless } from '../../parts/Endless';
import { KINDS, kindOf } from '../../parts/kinds';
import { openMenu } from '../../parts/Menu';
import { Slide } from '../../parts/Moving';
import { Plate, useInset } from '../../parts/Plate';
import { mouse, useKeys, type Mouse } from '../../parts/mouse';
import { sizeText } from '../../parts/size';
import { Still } from '../../parts/Still';
import { Trouble } from '../../parts/Trouble';
import { Viewer } from '../../parts/Viewer';
import { Faint } from '../../parts/Words';
import { usePrefs, type Prefs } from '../../link/prefs';
import { FreeSpace } from '../status';
import { dragging, dropOn, useDrag, type Load } from '../transfers/drag';
import { take, WAYS, waysToTake } from '../transfers/take';

import { FasterFiles } from './FasterFiles';
import { Places } from './Places';
import { sortBy, Toolbar } from './Toolbar';

import { carry, duplicate, hold, letGo, newFolder, paste, placeOf, remove, rename, useHeld } from './change';
import { goBack, goForward, listed, openFolder, parentOf, RECENT, refresh, sendHere, useFiles, useFilesLook, type Placed, type SortBy } from './store';
import { GAP } from '@/utils/gap';

const WIDE = 820;
/** Drawn at a time: a folder can hold thousands. */
const STEP = 120;
const NONE: string[] = [];
const VIEWED = ['picture', 'video', 'sound'];

const day = (time: number) => new Date(time).toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const choose = (paths: Iterable<string>) => useFiles.setState({ chosen: new Set(paths) });

const refs = (items: Placed[]) => items.filter((item) => !item.folder).map(({ path }) => ({ path }));

/** `way`: yours, unless it's said. */
function bring(items: Placed[], way?: Prefs['taking']) {
  const files = refs(items);
  void take(files, way);
  if (files.length < items.length) tell(files.length > 0 ? 'Folders were left out: LeafDesk only takes files.' : 'LeafDesk can’t take whole folders yet. Open it and choose the files.');
}

/** The phone's files, as a file manager shows them. */
export function Files() {
  const { path, items, more, problem, chosen, search } = useFiles();
  const look = useFilesLook();
  const taking = usePrefs((state) => state.taking);
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState<string | null>(null);
  /** Where a Shift click counts from. */
  const from = useRef<string | null>(null);
  useEffect(() => {
    if (!useFiles.getState().items) openFolder(useFiles.getState().path);
  }, []);

  useEffect(() => {
    window.addEventListener('blur', letGo);
    return () => window.removeEventListener('blur', letGo);
  }, []);
  const { held } = useHeld();

  const wide = width >= WIDE;
  const list = useMemo(() => listed(items ?? [], search, look), [items, search, look]);
  const picked = list.filter((item) => chosen.has(item.path));
  const viewable = list.filter((item) => VIEWED.includes(kindOf(item)));
  const quick = useLink(fast);
  const at = quick ? viewable.findIndex((item) => item.path === open) : -1;
  useNeed('viewing', at >= 0);

  const enter = (item: Placed) => {
    if (item.folder) openFolder(item.path);
    else if (VIEWED.includes(kindOf(item))) void needFast().then((here) => here && setOpen(item.path));
    else bring([item]);
  };
  const click = (event: Mouse, item: Placed) => {
    const { detail, shiftKey, ctrlKey, metaKey } = event.nativeEvent;
    if (shiftKey && from.current) {
      const ends = [list.findIndex((i) => i.path === from.current), list.findIndex((i) => i.path === item.path)].sort((a, b) => a - b);
      return choose(list.slice(Math.max(0, ends[0]), ends[1] + 1).map((i) => i.path));
    }
    from.current = item.path;
    if (ctrlKey || metaKey) return choose(chosen.has(item.path) ? [...chosen].filter((p) => p !== item.path) : [...chosen, item.path]);
    choose([item.path]);
    if (detail === 2) enter(item);
  };
  const menu = (event: Mouse, item: Placed) => {
    const these = chosen.has(item.path) ? picked : [item];
    if (!chosen.has(item.path)) choose([item.path]);
    const viewed = VIEWED.includes(kindOf(item));
    openMenu(event, [
      ...(these.length === 1 && (item.folder || viewed) ? [{ label: 'Open', Icon: item.folder ? FolderOpen : Eye, onPress: () => enter(item) }] : []),
      ...(these.some((i) => !i.folder) ? waysToTake(refs(these)) : []),
      ...(path === RECENT ? [{ label: 'Show in its folder', Icon: FolderOpen, onPress: () => openFolder(parentOf(item.path) ?? '') }] : []),
      { label: 'Cut', Icon: Scissors, onPress: () => hold(these, true) },
      { label: 'Copy to another folder', Icon: CopyPlus, onPress: () => hold(these, false) },
      ...(path === RECENT ? [] : [{ label: 'Duplicate', Icon: SquareStack, onPress: () => duplicate(these) }]),
      ...(these.length === 1 ? [{ label: 'Rename', Icon: Pencil, onPress: () => rename(item) }] : []),
      { label: 'Delete', Icon: Trash2, danger: true, onPress: () => remove(these) },
    ]);
  };
  /** What's selected goes along, if it's one of those. */
  const drag = (item: Placed) => {
    if (chosen.has(item.path)) return carry(picked);
    choose([item.path]);
    return carry([item]);
  };
  /** Beside what's listed: the folder itself. */
  const folderMenu = (event: Mouse) => {
    choose([]);
    openMenu(event, [
      ...(path === RECENT ? [] : [{ label: 'New folder', Icon: FolderPlus, onPress: newFolder }, { label: 'Paste', Icon: ClipboardPaste, onPress: paste }, { label: 'Send files here', Icon: Upload, onPress: () => sendHere('chosen') }]),
      { label: 'Refresh', Icon: RefreshCw, onPress: refresh },
    ]);
  };

  useKeys((event) => {
    const { key, ctrlKey, metaKey, altKey, shiftKey } = event;
    if (altKey && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      (key === 'ArrowLeft' ? goBack : goForward)();
    } else if ((ctrlKey || metaKey) && key.toLowerCase() === 'a') {
      choose(list.map((item) => item.path));
    } else if ((ctrlKey || metaKey) && key.toLowerCase() === 'c' && picked.length > 0) {
      // For here, and for another folder on the phone.
      if (picked.some((item) => !item.folder)) bring(picked, 'copy');
      if (may('organise') || picked.every((item) => item.folder)) hold(picked, false);
    } else if ((ctrlKey || metaKey) && key.toLowerCase() === 'x' && picked.length > 0) {
      hold(picked, true);
    } else if ((ctrlKey || metaKey) && key.toLowerCase() === 'v' && path !== RECENT) {
      paste();
    } else if ((ctrlKey || metaKey) && shiftKey && key.toLowerCase() === 'n') {
      newFolder();
    } else if (key === 'F2' && picked.length === 1) {
      rename(picked[0]);
    } else if (key === 'F5') {
      refresh();
    } else if (key === 'Delete' && picked.length > 0) {
      remove(picked);
    } else if (key === 'Backspace') {
      const parent = parentOf(path);
      if (parent !== null) openFolder(parent);
    } else if (key === 'Escape') {
      choose([]);
    } else if (key === 'Enter' && picked.length > 0) {
      if (picked.length === 1) enter(picked[0]);
      else bring(picked);
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      const now = list.findIndex((item) => item.path === picked.at(key === 'ArrowDown' ? -1 : 0)?.path);
      const next = list[Math.max(0, Math.min(list.length - 1, now + (key === 'ArrowDown' ? 1 : -1)))];
      if (!next) return false;
      choose(shiftKey ? [...chosen, next.path] : [next.path]);
      from.current = next.path;
      document.getElementById(`file:${next.path}`)?.scrollIntoView({ block: 'nearest' });
    } else {
      return false;
    }
    return true;
  }, at < 0);

  const size = picked.reduce((all, item) => all + item.size, 0);
  return (
    <View style={[styles.page, wide && styles.beside]}>
      <Places wide={wide} />
      <Plate style={styles.fill}>
        <Toolbar wide={wide} />
        <FasterFiles />
        {wide && !look.grid && list.length > 0 ? <Heads /> : null}
        <Slide short id={path} at={path === RECENT ? null : path.split('/').filter(Boolean).length}>
          <ScrollView style={styles.fill} contentContainerStyle={styles.list} {...mouse({ onContextMenu: folderMenu })}>
            <Rows key={`${look.sort} ${look.backwards} ${search}`} list={list} chosen={chosen} cut={held?.cut ? held.paths : NONE} grid={look.grid} wide={wide} onClick={click} onMenu={menu} onDrag={drag} />
            {problem ? <View style={styles.say}><Trouble message={problem} onRetry={() => openFolder(path)} /></View> : null}
            {!problem && (items === null || list.length === 0) ? <View style={styles.say}><Faint>{items === null ? 'Loading…' : search ? 'Nothing here has that in its name.' : 'Nothing here.'}</Faint></View> : null}
            {more ? <View style={styles.say}><Faint>There’s more here than LeafDesk can list.</Faint></View> : null}
          </ScrollView>
        </Slide>
        <View style={styles.foot}>
          <View style={styles.fill}>
            <Faint>{picked.length > 0 ? `${picked.length} selected${size > 0 ? `${GAP}${sizeText(size)}` : ''}` : items ? `${list.length} ${list.length === 1 ? 'item' : 'items'}${wide ? `${GAP}Drop files here to send them to your phone` : ''}` : ''}</Faint>
          </View>
          <FreeSpace />
          {picked.some((item) => !item.folder) ? <Button label={WAYS[taking].label} main onPress={() => bring(picked)} /> : null}
        </View>
      </Plate>
      {at >= 0 ? (
        <Portal>
          <Viewer
            item={{ what: { path: viewable[at].path }, name: viewable[at].name, kind: kindOf(viewable[at]), detail: `${day(viewable[at].time)}${GAP}${sizeText(viewable[at].size)}` }}
            onPrevious={at > 0 ? () => setOpen(viewable[at - 1].path) : undefined}
            onNext={at < viewable.length - 1 ? () => setOpen(viewable[at + 1].path) : undefined}
            actions={waysToTake(refs([viewable[at]]))}
            onClose={() => setOpen(null)}
          />
        </Portal>
      ) : null}
    </View>
  );
}

/** The columns' names: click one to sort by it. */
function Heads() {
  const colors = useColors();
  const fonts = useFontFamily();
  const { sort, backwards } = useFilesLook();
  const head = (by: SortBy, label: string, style: object) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`Sort by ${label.toLowerCase()}`} onPress={() => sortBy(by)} style={style}>
      <Text style={[styles.small, { color: sort === by ? colors.text : colors.textMuted, fontFamily: fonts.medium }]}>{`${label}${sort === by ? (backwards ? ' ↓' : ' ↑') : ''}`}</Text>
    </Pressable>
  );
  return (
    <View style={styles.heads}>
      {head('name', 'Name', styles.fill)}
      {head('time', 'Date changed', styles.date)}
      {head('kind', 'Kind', styles.kind)}
      {head('size', 'Size', styles.sizeHead)}
    </View>
  );
}

interface RowsProps {
  list: Placed[];
  chosen: ReadonlySet<string>;
  /** Paths on their way elsewhere. */
  cut: string[];
  grid: boolean;
  wide: boolean;
  onClick: (event: Mouse, item: Placed) => void;
  onMenu: (event: Mouse, item: Placed) => void;
  onDrag: (item: Placed) => Load | null;
}

function Rows({ list, chosen, cut, grid, wide, onClick, onMenu, onDrag }: RowsProps) {
  const [shown, setShown] = useState(STEP);
  const Item = grid ? Tile : Row;
  return (
    <>
      <View style={grid ? styles.tiles : undefined} accessibilityRole="list">
        {list.slice(0, shown).map((item) => (
          <Item key={item.path} item={item} wide={wide} chosen={chosen.has(item.path)} cut={cut.includes(item.path)} onClick={(event) => onClick(event, item)} onMenu={(event) => onMenu(event, item)} onDrag={() => onDrag(item)} />
        ))}
      </View>
      {shown < list.length ? <Endless key={shown} onNear={() => setShown(shown + STEP)} /> : null}
    </>
  );
}

interface ItemProps {
  item: Placed;
  wide: boolean;
  chosen: boolean;
  cut: boolean;
  onClick: (event: Mouse) => void;
  onMenu: (event: Mouse) => void;
  onDrag: () => Load | null;
}

/** Not a Pressable: that keeps which button and which keys to itself. The arrow keys and Enter work on the list as a whole. */
function Clickable({ item, chosen, cut, onClick, onMenu, onDrag, style, children }: Omit<ItemProps, 'wide'> & { style: ViewStyle; children: ReactNode }) {
  const colors = useColors();
  const inset = useInset();
  const [over, setOver] = useState(false);
  const place = item.folder ? placeOf(item.path) : null;
  const dropping = useDrag((drag) => place !== null && drag.over === place);
  return (
    <View
      {...(place ? dropOn(place) : null)}
      nativeID={`file:${item.path}`}
      accessibilityRole="button"
      accessibilityLabel={item.name}
      accessibilityState={{ selected: chosen }}
      {...mouse({ onClick, onContextMenu: onMenu, onPointerDown: dragging(onDrag), onPointerEnter: () => setOver(true), onPointerLeave: () => setOver(false) })}
      style={[style, cut && styles.cut, dropping ? { backgroundColor: `${colors.accent}55` } : chosen ? { backgroundColor: `${colors.accent}33` } : over && { backgroundColor: inset }]}
    >
      {children}
    </View>
  );
}

function Row({ item, wide, chosen, cut, onClick, onMenu, onDrag }: ItemProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const kind = kindOf(item);
  const { Icon, colour, label } = KINDS[kind];
  const small = [styles.small, { color: colors.textMuted, fontFamily: fonts.regular }];
  return (
    <Clickable item={item} chosen={chosen} cut={cut} onClick={onClick} onMenu={onMenu} onDrag={onDrag} style={styles.row}>
      <Icon size={20} color={colour} fill={kind === 'folder' ? colour : 'none'} />
      <View style={styles.fill}>
        <Text numberOfLines={1} style={[styles.name, { color: colors.text, fontFamily: fonts.medium }]}>{item.name}</Text>
        {wide || item.folder ? null : <Text style={small}>{`${sizeText(item.size)}${GAP}${day(item.time)}`}</Text>}
      </View>
      {wide ? (
        <>
          <Text numberOfLines={1} style={[small, styles.date]}>{day(item.time)}</Text>
          <Text numberOfLines={1} style={[small, styles.kind]}>{label}</Text>
          <Text numberOfLines={1} style={[small, styles.size]}>{item.folder ? '' : sizeText(item.size)}</Text>
        </>
      ) : null}
    </Clickable>
  );
}

function Tile({ item, chosen, cut, onClick, onMenu, onDrag }: ItemProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const kind = kindOf(item);
  const { Icon, colour } = KINDS[kind];
  const icon = <Icon size={42} strokeWidth={1.4} color={colour} fill={kind === 'folder' ? colour : 'none'} />;
  return (
    <Clickable item={item} chosen={chosen} cut={cut} onClick={onClick} onMenu={onMenu} onDrag={onDrag} style={styles.tile}>
      {kind === 'picture' || kind === 'video' ? <Still what={{ path: item.path }} style={styles.picture} missing={icon} /> : <View style={[styles.picture, styles.centre]}>{icon}</View>}
      <Text numberOfLines={2} style={[styles.small, styles.under, { color: colors.text, fontFamily: fonts.medium }]}>{item.name}</Text>
    </Clickable>
  );
}

const styles = StyleSheet.create({
  cut: { opacity: 0.45 },
  page: { flex: 1, minHeight: 0, gap: 12 },
  beside: { flexDirection: 'row' },
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  heads: { flexDirection: 'row', gap: 12, paddingLeft: 54, paddingRight: 22, paddingVertical: 6 },
  list: { paddingHorizontal: 12, paddingBottom: 12 },
  say: { padding: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, cursor: 'auto', userSelect: 'none' },
  name: { fontSize: 14 },
  small: { fontSize: 12.5 },
  date: { width: 170 },
  kind: { width: 90 },
  size: { width: 70, textAlign: 'right' },
  sizeHead: { width: 70, alignItems: 'flex-end' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: { width: 124, padding: 8, gap: 6, borderRadius: 14, alignItems: 'center', cursor: 'auto', userSelect: 'none' },
  picture: { width: 108, height: 84, borderRadius: 10 },
  centre: { alignItems: 'center', justifyContent: 'center' },
  under: { textAlign: 'center' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 20, paddingVertical: 6 },
});
