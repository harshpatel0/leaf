import { CopyCheck, Eye, RefreshCw, Trash2, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { DeskAlbum, DeskPhoto } from '@/desk/format';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

import { Portal } from '../../../shims/Portal';
import { Endless } from '../../parts/Endless';
import { IconButton } from '../../parts/IconButton';
import { openMenu } from '../../parts/Menu';
import { Slide } from '../../parts/Moving';
import { Plate, useInset } from '../../parts/Plate';
import { Still } from '../../parts/Still';
import { Trouble } from '../../parts/Trouble';
import { Viewer } from '../../parts/Viewer';
import { Faint, Title } from '../../parts/Words';
import { FreeSpace } from '../status';
import { dropOn, useDrag } from '../transfers/drag';
import { waysToTake } from '../transfers/take';

import { Duplicates } from './Duplicates';
import { called, viewed } from './show';
import { Thumb, useThumbKeys } from './Thumb';

import { addToAlbum, closeCopies, findCopies, more, openAlbum, refresh, removePhotos, usePhotos } from './store';

const WIDE = 820;

export function Photos() {
  const { list, albums, album, before, loading, problem, bin, copies } = usePhotos();
  const [open, setOpen] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  // A Leaf that can't delete photos says nothing of a bin.
  const canRemove = bin !== undefined;
  /** With the viewer open, the next one takes its place. */
  const remove = (id: string) => {
    const i = list?.findIndex((p) => p.id === id) ?? -1;
    if (!list || i < 0) return;
    removePhotos([id], called(list[i]), () => setOpen((now) => (now === id ? ((list[i + 1] ?? list[i - 1])?.id ?? null) : now)));
  };
  useThumbKeys(open === null && !copies, canRemove ? remove : undefined);
  useEffect(() => {
    if (!usePhotos.getState().list) void refresh();
  }, []);
  const months = useMemo(() => byMonth(list ?? []), [list]);

  const wide = width >= WIDE;
  const at = list?.findIndex((p) => p.id === open) ?? -1;
  const name = albums.find((a) => a.id === album)?.name ?? 'All photos';
  /** Any album but the one it's being looked at in. */
  const onto = (photo: string) => (place: string) => {
    const to = albums.find(({ id }) => placeOf(id) === place && id !== album);
    return to ? { words: `Add to ${to.name}`, drop: () => void addToAlbum(photo, to) } : null;
  };
  return (
    <View style={[styles.page, wide && styles.beside]}>
      {albums.length > 0 ? (
        <Plate style={wide ? styles.albums : undefined}>
          <ScrollView horizontal={!wide} contentContainerStyle={wide ? styles.tall : styles.flat}>
            <Album name="All photos" cover={albums[0].cover} chosen={album === null} wide={wide} onPress={() => openAlbum(null)} />
            {albums.map((a) => <Album key={a.id} {...a} place={placeOf(a.id)} chosen={a.id === album} wide={wide} onPress={() => openAlbum(a.id)} />)}
          </ScrollView>
        </Plate>
      ) : null}
      <Plate style={styles.fill}>
        <View style={styles.top}>
          <View style={styles.fill}>
            <Title>{copies ? 'Duplicates' : name}</Title>
          </View>
          <FreeSpace />
          {copies ? (
            <IconButton Icon={X} label="Back to photos" hinted onPress={closeCopies} />
          ) : (
            <>
              {canRemove ? <IconButton Icon={CopyCheck} label="Find duplicates" hinted onPress={() => void findCopies()} /> : null}
              <IconButton Icon={RefreshCw} label="Refresh" onPress={() => void refresh()} />
            </>
          )}
        </View>
        <Slide short id={copies ? 'copies' : `album ${album ?? ''}`} at={copies ? null : albums.findIndex((a) => a.id === album)}>
          {copies ? <Duplicates copies={copies} /> : <ScrollView contentContainerStyle={styles.list}>
            {months.map(({ month, photos }) => (
              <View key={month} style={styles.month}>
                <Faint>{month}</Faint>
                <View style={styles.grid}>
                  {photos.map((p) => (
                    <Thumb
                      key={p.id}
                      photo={p}
                      size={wide ? 148 : 104}
                      onto={onto(p.id)}
                      onOpen={() => setOpen(p.id)}
                      onMenu={(event) =>
                        openMenu(event, [
                          { label: 'Open', Icon: Eye, onPress: () => setOpen(p.id) },
                          ...waysToTake([{ photo: p.id }]),
                          ...(canRemove ? [{ label: 'Delete', Icon: Trash2, onPress: () => remove(p.id) }] : []),
                        ])
                      }
                    />
                  ))}
                </View>
              </View>
            ))}
            {list?.length === 0 ? <Faint>There are no photos here.</Faint> : null}
            {problem ? <Trouble message={problem} onRetry={() => void (list ? more() : refresh())} /> : null}
            {loading ? <Faint>Loading…</Faint> : null}
            {before && !loading && !problem ? <Endless key={before} onNear={() => void more()} /> : null}
          </ScrollView>}
        </Slide>
      </Plate>
      {list && at >= 0 ? (
        <Portal>
          <Viewer
            item={viewed(list[at])}
            onPrevious={at > 0 ? () => setOpen(list[at - 1].id) : undefined}
            onNext={
              at < list.length - 1
                ? () => {
                    setOpen(list[at + 1].id);
                    // So going on and on isn't stopped by the end of a page.
                    if (at > list.length - 6) void more();
                  }
                : undefined
            }
            actions={waysToTake([{ photo: list[at].id }])}
            onRemove={canRemove ? () => remove(list[at].id) : undefined}
            onClose={() => setOpen(null)}
          />
        </Portal>
      ) : null}
    </View>
  );
}

const placeOf = (album: string) => `album:${album}`;

function byMonth(list: DeskPhoto[]): { month: string; photos: DeskPhoto[] }[] {
  const months = new Map<string, DeskPhoto[]>();
  for (const photo of list) {
    const month = new Date(photo.time).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
    const had = months.get(month);
    if (had) had.push(photo);
    else months.set(month, [photo]);
  }
  return [...months].map(([month, photos]) => ({ month, photos }));
}

function Album({ name, cover, count, place, chosen, wide, onPress }: Omit<DeskAlbum, 'id' | 'count'> & { count?: number; /** For dragging a photo here. */ place?: string; chosen: boolean; wide: boolean; onPress: () => void }) {
  const colors = useColors();
  const inset = useInset();
  const fonts = useFontFamily();
  const over = useDrag((drag) => place !== undefined && drag.over === place);
  return (
    <Pressable
      {...(place ? dropOn(place) : null)}
      accessibilityRole="button"
      accessibilityState={{ selected: chosen }}
      onPress={onPress}
      style={(state) => [styles.album, !wide && styles.short, (chosen || (state as { hovered?: boolean }).hovered) && { backgroundColor: inset }, over && { backgroundColor: `${colors.accent}55` }]}
    >
      <Still what={{ photo: cover }} style={styles.cover} />
      <View style={wide ? styles.fill : undefined}>
        <Text numberOfLines={1} style={[styles.name, { color: colors.text, fontFamily: fonts.medium }]}>{name}</Text>
        {count === undefined ? null : <Text style={[styles.count, { color: colors.textMuted, fontFamily: fonts.regular }]}>{count.toLocaleString('en-AU')}</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, gap: 12 },
  beside: { flexDirection: 'row' },
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  albums: { width: 236 },
  tall: { padding: 10, gap: 2 },
  flat: { padding: 8, gap: 4 },
  album: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 6, borderRadius: 14 },
  short: { maxWidth: 190, paddingRight: 12 },
  cover: { width: 42, height: 42, borderRadius: 10 },
  name: { fontSize: 14 },
  count: { fontSize: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 6 },
  list: { paddingHorizontal: 18, paddingBottom: 18, gap: 16 },
  month: { gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
