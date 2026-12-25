import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import type { DeskPhoto } from '@/desk/format';
import { useColors } from '@/hooks/useColors';
import { Surface } from '@/ui/Surface';

import { Button } from '../../parts/Button';
import { sizeText } from '../../parts/size';
import { Trouble } from '../../parts/Trouble';
import { Faint, Title } from '../../parts/Words';
import { getFile } from '../transfers';

import { more, openPhoto, picture, refresh, usePhotos } from '.';

const SMALL = 256;
const LARGE = 1600;

export function Photos() {
  const { list, before, loading, problem, open } = usePhotos();
  useEffect(() => {
    if (!usePhotos.getState().list) void more();
  }, []);

  const at = list?.findIndex((p) => p.id === open) ?? -1;
  if (list && at >= 0) return <Viewer photo={list[at]} newer={list[at - 1]} older={list[at + 1]} />;
  return (
    <>
      {list ? (
        <View style={styles.row}>
          <Button label="Refresh" onPress={refresh} />
        </View>
      ) : null}
      {list?.length === 0 ? <Faint>There are no photos on your phone.</Faint> : null}
      <View style={styles.grid}>{list?.map((p) => <Thumb key={p.id} photo={p} />)}</View>
      {problem ? <Trouble message={problem} onRetry={() => void more()} /> : null}
      {loading ? <Faint>Loading…</Faint> : null}
      {before && !loading && !problem ? (
        <View style={styles.row}>
          <Button label="Show more" onPress={() => void more()} />
        </View>
      ) : null}
    </>
  );
}

const when = (time: number) => new Date(time).toLocaleString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Undefined while it's coming, null when the phone can't make one. */
function usePicture(photo: string, size: number): string | null | undefined {
  const [shown, setShown] = useState<{ of: string; uri: string | null }>();
  useEffect(() => {
    let here = true;
    const show = (uri: string | null) => {
      if (here) setShown({ of: photo, uri });
    };
    picture(photo, size).then(show, () => show(null));
    return () => {
      here = false;
    };
  }, [photo, size]);
  return shown?.of === photo ? shown.uri : undefined;
}

function Thumb({ photo }: { photo: DeskPhoto }) {
  const colors = useColors();
  const uri = usePicture(photo.id, SMALL);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${photo.video ? 'Video' : 'Photo'}, ${when(photo.time)}`}
      onPress={() => openPhoto(photo.id)}
      style={[styles.thumb, { backgroundColor: colors.surfaceElevated }]}
    >
      {uri ? <Image source={{ uri }} style={styles.picture} resizeMode="cover" /> : null}
      {photo.video || uri === null ? (
        <View style={[styles.label, { backgroundColor: colors.backgroundSolid }]}>
          <Faint>{photo.video ? 'Video' : photo.name}</Faint>
        </View>
      ) : null}
    </Pressable>
  );
}

function Viewer({ photo, newer, older }: { photo: DeskPhoto; newer?: DeskPhoto; older?: DeskPhoto }) {
  const small = usePicture(photo.id, SMALL);
  const large = usePicture(photo.id, LARGE);
  const uri = large ?? small;
  return (
    <Surface material="card" radius={26} style={styles.viewer}>
      <View style={styles.row}>
        <Button label="Back" onPress={() => openPhoto(null)} />
        {newer ? <Button label="Newer" onPress={() => openPhoto(newer.id)} /> : null}
        {older ? <Button label="Older" onPress={() => openPhoto(older.id)} /> : null}
        <Button label="Copy to this computer" main onPress={() => getFile({ photo: photo.id })} />
      </View>
      {uri ? <Image source={{ uri }} style={styles.large} resizeMode="contain" accessibilityLabel={photo.name} /> : <Faint>{large === null ? 'Your phone can’t show this one, but you can still copy it.' : 'Loading…'}</Faint>}
      <Title>{photo.name}</Title>
      <Faint>{`${when(photo.time)} · ${sizeText(photo.size)}${photo.video ? ' · Copy this video to play it' : ''}`}</Faint>
    </Surface>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  thumb: { flexBasis: '23%', flexGrow: 1, maxWidth: '32%', aspectRatio: 1, borderRadius: 14, overflow: 'hidden' },
  picture: { width: '100%', height: '100%' },
  label: { position: 'absolute', left: 6, bottom: 6, maxWidth: '88%', borderRadius: 10, paddingHorizontal: 8, opacity: 0.85 },
  viewer: { padding: 20, gap: 12 },
  large: { width: '100%', height: 420 },
});
