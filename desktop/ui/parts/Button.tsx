import { StyleSheet, Text } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PressableSurface } from '@/ui/Surface';

export function Button({ label, onPress, main = false, small = false }: { label: string; onPress: () => void; main?: boolean; /** In a toast. */ small?: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <PressableSurface material={main ? 'accent' : 'inset'} radius={small ? 15 : 22} onPress={onPress} style={[styles.button, small && styles.small]} accessibilityRole="button">
      <Text style={[styles.label, small && styles.smallLabel, { fontFamily: fonts.semibold, color: main ? colors.accentInk : colors.text }]}>{label}</Text>
    </PressableSurface>
  );
}

const styles = StyleSheet.create({
  button: { height: 44, paddingHorizontal: 18, justifyContent: 'center' },
  label: { fontSize: 15, position: 'relative' },
  small: { height: 30, paddingHorizontal: 12 },
  smallLabel: { fontSize: 13 },
});
