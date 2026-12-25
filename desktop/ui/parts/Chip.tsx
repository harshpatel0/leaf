import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PressableSurface } from '@/ui/Surface';

export function Chip({ label, onPress, on = false, Icon }: { label: string; onPress: () => void; on?: boolean; Icon?: LucideIcon }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const ink = on ? colors.accentInk : colors.text;
  return (
    <PressableSurface material={on ? 'accent' : 'card'} radius={17} onPress={onPress} style={styles.chip} accessibilityRole="button" accessibilityState={{ selected: on }}>
      {Icon ? <Icon size={15} color={ink} /> : null}
      <Text numberOfLines={1} style={[styles.label, { color: ink, fontFamily: fonts.medium }]}>{label}</Text>
    </PressableSurface>
  );
}

const styles = StyleSheet.create({
  chip: { height: 34, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 7 },
  label: { fontSize: 14, position: 'relative' },
});
