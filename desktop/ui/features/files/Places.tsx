import { Camera, Clock, Download, FileText, Film, Image, Music, Smartphone, type LucideIcon } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

import { openFolder, RECENT, useFiles } from './store';

/** Android makes these for every phone. */
const PLACES: { label: string; path: string; Icon: LucideIcon }[] = [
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
  const colors = useColors();
  const fonts = useFontFamily();
  const path = useFiles((state) => state.path);
  // The closest one around the folder that's open.
  const chosen = PLACES.filter((p) => p.path === path || (p.path && path.startsWith(`${p.path}/`))).at(-1)?.path ?? '';
  return (
    <Surface material="card" radius={26} style={wide ? styles.side : undefined}>
      <ScrollView horizontal={!wide} contentContainerStyle={styles.list}>
        {PLACES.map(({ label, path: to, Icon }) => (
          <Pressable
            key={to}
            accessibilityRole="button"
            accessibilityState={{ selected: to === chosen }}
            onPress={() => openFolder(to)}
            style={(state) => [styles.place, (to === chosen || (state as { hovered?: boolean }).hovered) && { backgroundColor: colors.surfaceElevated }]}
          >
            <Icon size={18} color={to === chosen ? colors.accentText : colors.textMuted} />
            <Text style={[styles.label, { color: colors.text, fontFamily: fonts.medium }]}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </Surface>
  );
}

const styles = StyleSheet.create({
  side: { width: 190 },
  list: { padding: 10, gap: 2 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 38, paddingHorizontal: 12, borderRadius: 12 },
  label: { fontSize: 14 },
});
