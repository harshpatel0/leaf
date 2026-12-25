import { ArrowDownUp, ArrowLeft, ArrowRight, ArrowUp, ClipboardPaste, FolderPlus, LayoutGrid, List, RefreshCw, Search, Upload } from 'lucide-react-native';
import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

import { IconButton } from '../../parts/IconButton';
import { openMenu } from '../../parts/Menu';
import { useInset } from '../../parts/Plate';

import { dropOn, useDrag } from '../transfers/drag';

import { newFolder, paste, placeOf, useHeld } from './change';
import { goBack, goForward, openFolder, parentOf, RECENT, refresh, sendHere, useFiles, useFilesLook, type SortBy } from './store';

const SORTS: { by: SortBy; label: string }[] = [
  { by: 'name', label: 'Name' },
  { by: 'time', label: 'Date changed' },
  { by: 'size', label: 'Size' },
  { by: 'kind', label: 'Kind' },
];

/** The other way round if it's already by that. Dates and sizes start with the most. */
export const sortBy = (by: SortBy): void => useFilesLook.setState(({ sort, backwards }) => ({ sort: by, backwards: sort === by ? !backwards : by === 'time' || by === 'size' }));

export function Toolbar({ wide }: { wide: boolean }) {
  const colors = useColors();
  const inset = useInset();
  const fonts = useFontFamily();
  const { path, back, forward, search } = useFiles();
  const { sort, grid } = useFilesLook();
  const { held } = useHeld();
  const parent = parentOf(path);
  const searching = (
    <View style={[styles.search, { backgroundColor: inset }]}>
      <Search size={15} color={colors.textMuted} />
      <TextInput
        value={search}
        onChangeText={(next) => useFiles.setState({ search: next, chosen: new Set() })}
        onKeyPress={(event) => event.nativeEvent.key === 'Escape' && useFiles.setState({ search: '' })}
        placeholder="Search this folder"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Search this folder"
        style={[styles.searchText, { color: colors.text, fontFamily: fonts.regular }]}
      />
    </View>
  );
  return (
    <View style={styles.all}>
      <View style={styles.bar}>
        <IconButton Icon={ArrowLeft} label="Back" disabled={back.length === 0} onPress={goBack} />
        <IconButton Icon={ArrowRight} label="Forward" disabled={forward.length === 0} onPress={goForward} />
        <IconButton Icon={ArrowUp} label="Up a folder" disabled={parent === null} onPress={() => parent !== null && openFolder(parent)} />
        <Crumbs path={path} />
        {wide ? searching : null}
        <IconButton Icon={RefreshCw} label="Refresh" onPress={refresh} />
        <IconButton Icon={ArrowDownUp} label="Sort" onPress={(event) => openMenu(event, SORTS.map(({ by, label }) => ({ label, chosen: by === sort, onPress: () => sortBy(by) })))} />
        <IconButton Icon={grid ? List : LayoutGrid} label={grid ? 'Show as a list' : 'Show as a grid'} onPress={() => useFilesLook.setState({ grid: !grid })} />
        {path === RECENT ? null : <IconButton Icon={FolderPlus} label="New folder" onPress={newFolder} />}
        {held && path !== RECENT ? <IconButton on Icon={ClipboardPaste} label={`${held.cut ? 'Move' : 'Copy'} ${held.paths.length === 1 ? 'it' : `${held.paths.length} items`} here`} onPress={paste} /> : null}
        <IconButton Icon={Upload} label={path && path !== RECENT ? 'Send files here' : 'Send files to Downloads'} onPress={() => sendHere('chosen')} />
      </View>
      {wide ? null : searching}
    </View>
  );
}

/** Where you are, each part a way back to it. */
function Crumbs({ path }: { path: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const over = useDrag((drag) => drag.over);
  const names = path === RECENT ? [] : path.split('/').filter(Boolean);
  const all = [{ name: path === RECENT ? 'Recent' : 'Your phone', to: path === RECENT ? RECENT : '' }, ...names.map((name, i) => ({ name, to: names.slice(0, i + 1).join('/') }))];
  return (
    <View style={styles.crumbs}>
      {all.map(({ name, to }, i) => {
        const last = i === all.length - 1;
        return (
          <Fragment key={to}>
            {i > 0 ? <Text style={{ color: colors.textMuted }}>›</Text> : null}
            <Pressable accessibilityRole="button" disabled={last} onPress={() => openFolder(to)} {...(to === RECENT ? null : dropOn(placeOf(to)))} style={[styles.crumb, last && styles.last, over === placeOf(to) && { backgroundColor: `${colors.accent}55` }]}>
              <Text numberOfLines={1} style={[styles.name, { color: last ? colors.text : colors.textMuted, fontFamily: last ? fonts.bold : fonts.medium }]}>{name}</Text>
            </Pressable>
          </Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 6, gap: 8 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  crumbs: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, overflow: 'hidden' },
  crumb: { flexShrink: 1, minWidth: 24, borderRadius: 8 },
  last: { flexShrink: 0, maxWidth: '100%' },
  name: { fontSize: 15 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 34, borderRadius: 17, paddingHorizontal: 12, marginRight: 4 },
  searchText: { fontSize: 14, height: 34, width: 150, flexGrow: 1 },
});
