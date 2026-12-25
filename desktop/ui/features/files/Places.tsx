import { Camera, Clock, Download, FileText, Film, Image, Music, Smartphone, type LucideIcon } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

import { Plate, useInset } from '../../parts/Plate';
import { dropOn, useDrag } from '../transfers/drag';

import { placeOf } from './change';
import { openFolder, RECENT, useFiles } from './store';

interface Place {
  label: string;
  path: string;
  Icon: LucideIcon;
}

/** Android makes these for every phone. */
const PLACES: Place[] = [
  { label: 'Recent', path: RECENT, Icon: Clock },
  { label: 'Your phone', path: '', Icon: Smartphone },
  { label: 'Downloads', path: 'Download', Icon: Download },
  { label: 'Documents', path: 'Documents', Icon: FileText },
  { label: 'Pictures', path: 'Pictures', Icon: Image },
  { label: 'Camera', path: 'DCIM', Icon: Camera },
  { label: 'Videos', path: 'Movies', Icon: Film },
  { label: 'Music', path: 'Music', Icon: Music },
];

/** Down the side, or along the top of a narrow window. */
export function Places({ wide }: { wide: boolean }) {
  const path = useFiles((state) => state.path);
  // The closest one around the folder that's open.
  const chosen = PLACES.filter((p) => p.path === path || (p.path && path.startsWith(`${p.path}/`))).at(-1)?.path ?? '';
  return (
    <Plate style={wide ? styles.side : undefined}>
      <ScrollView horizontal={!wide} contentContainerStyle={styles.list}>
        {PLACES.map((place) => <PlaceRow key={place.path} place={place} chosen={place.path === chosen} />)}
      </ScrollView>
    </Plate>
  );
}

function PlaceRow({ place: { label, path, Icon }, chosen }: { place: Place; chosen: boolean }) {
  const colors = useColors();
  const inset = useInset();
  const fonts = useFontFamily();
  const over = useDrag((drag) => drag.over === placeOf(path));
  return (
    <Pressable
      {...(path === RECENT ? null : dropOn(placeOf(path)))}
      accessibilityRole="button"
      accessibilityState={{ selected: chosen }}
      onPress={() => openFolder(path)}
      style={(state) => [styles.place, (chosen || (state as { hovered?: boolean }).hovered) && { backgroundColor: inset }, over && { backgroundColor: `${colors.accent}55` }]}
    >
      <Icon size={18} color={chosen ? colors.text : colors.textMuted} />
      <Text style={[styles.label, { color: colors.text, fontFamily: fonts.medium }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  side: { width: 190 },
  list: { padding: 10, gap: 2 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 38, paddingHorizontal: 12, borderRadius: 12 },
  label: { fontSize: 14 },
});
