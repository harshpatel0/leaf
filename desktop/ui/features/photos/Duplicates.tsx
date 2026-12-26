import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { DeskCopy } from '@/desk/format';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { GAP } from '@/utils/gap';

import { Button } from '../../parts/Button';
import { Link } from '../../parts/Link';
import { useInset } from '../../parts/Plate';
import { sizeText } from '../../parts/size';
import { Still } from '../../parts/Still';
import { Trouble } from '../../parts/Trouble';
import { Faint } from '../../parts/Words';

import { when } from './show';
import { findCopies, removePhotos, usePhotos, type Copies } from './store';

/** As many sets as are drawn at first, and with each “Show more”. */
const SOME = 40;

const nameOf = (group: DeskCopy[]) => group.map((p) => p.id).join(' ');

/** Photos the phone has more than once: you choose which of each to keep, and the rest go. */
export function Duplicates({ copies }: { copies: Copies }) {
  const { groups, problem } = copies;
  /** By the group: the photo to keep, or null for all of them. The first, until you choose. */
  const [kept, setKept] = useState<Record<string, string | null>>({});
  const [most, setMost] = useState(SOME);
  if (problem) return <View style={styles.list}><Trouble message={problem} onRetry={() => void findCopies()} /></View>;
  if (!groups) {
    return (
      <View style={[styles.list, styles.looking]}>
        <ActivityIndicator size="small" />
        <Faint>Your phone is comparing your photos and videos. This can take a few minutes.</Faint>
      </View>
    );
  }
  if (groups.length === 0) return <View style={styles.list}><Faint>No duplicates. Every photo and video on your phone is different.</Faint></View>;

  const keeps = (group: DeskCopy[]) => {
    const chosen = kept[nameOf(group)];
    return chosen === undefined ? group[0].id : chosen;
  };
  // Only what's drawn: nothing goes that you haven't been shown.
  const shown = groups.slice(0, most);
  const extra = shown.flatMap((group) => (keeps(group) === null ? [] : group.filter((p) => p.id !== keeps(group))));
  return (
    <View style={styles.fill}>
      <View style={styles.top}>
        <View style={styles.fill}>
          <Faint>These are exactly the same file. Press the one to keep.</Faint>
        </View>
        {extra.length > 0 ? (
          <Button main label={`Delete ${extra.length} ${extra.length === 1 ? 'copy' : 'copies'} (${sizeText(extra.reduce((sum, p) => sum + p.size, 0))})`} onPress={() => removePhotos(extra.map((p) => p.id), extra.length === 1 ? 'this copy' : `${extra.length} copies`)} />
        ) : null}
      </View>
      <ScrollView contentContainerStyle={styles.list}>
        {shown.map((group) => {
          const name = nameOf(group);
          const keep = keeps(group);
          return (
            <View key={name} style={styles.group}>
              <View style={styles.about}>
                <Faint>{`${group[0].name}${GAP}${sizeText(group[0].size)} each`}</Faint>
                <Link label={keep === null ? 'Keep only one' : 'Keep them all'} onPress={() => setKept((had) => ({ ...had, [name]: keep === null ? group[0].id : null }))} />
              </View>
              <View style={styles.row}>
                {group.map((photo) => (
                  <Copy key={photo.id} photo={photo} keep={keep === null || keep === photo.id} onPress={() => setKept((had) => ({ ...had, [name]: photo.id }))} />
                ))}
              </View>
            </View>
          );
        })}
        {groups.length > most ? <Button label="Show more" onPress={() => setMost(most + SOME)} /> : null}
      </ScrollView>
    </View>
  );
}

function Copy({ photo, keep, onPress }: { photo: DeskCopy; keep: boolean; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const inset = useInset();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: keep }} accessibilityLabel={`Keep the one in ${photo.album}, ${when(photo.time)}`} onPress={onPress} style={styles.copy}>
      <View style={[styles.picture, { backgroundColor: inset, borderColor: keep ? colors.accent : 'transparent' }]}>
        <Still what={{ photo: photo.id }} style={[styles.still, !keep && styles.going]} />
        {keep ? (
          <View style={[styles.tick, { backgroundColor: colors.accent }]}>
            <Check size={14} color={colors.accentInk} />
          </View>
        ) : null}
      </View>
      <Text numberOfLines={1} style={[styles.album, { color: colors.text, fontFamily: fonts.medium }]}>{photo.album}</Text>
      <Text numberOfLines={1} style={[styles.when, { color: colors.textMuted, fontFamily: fonts.regular }]}>{keep ? 'Keep' : 'Delete'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingBottom: 10, minHeight: 54 },
  list: { paddingHorizontal: 18, paddingBottom: 18, gap: 18 },
  looking: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  group: { gap: 8 },
  about: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  copy: { width: 132, gap: 2 },
  picture: { aspectRatio: 1, borderRadius: 14, borderWidth: 3, overflow: 'hidden', marginBottom: 4 },
  still: { width: '100%', height: '100%' },
  going: { opacity: 0.45 },
  tick: { position: 'absolute', right: 6, top: 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  album: { fontSize: 13 },
  when: { fontSize: 12 },
});
