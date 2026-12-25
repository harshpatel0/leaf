import { StyleSheet, Text } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PressableSurface } from '@/ui/Surface';

export function Button({ label, onPress, main = false }: { label: string; onPress: () => void; main?: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <PressableSurface material={main ? 'accent' : 'inset'} radius={22} onPress={onPress} style={styles.button} accessibilityRole="button">
      <Text style={[styles.label, { fontFamily: fonts.semibold, color: main ? colors.accentInk : colors.text }]}>{label}</Text>
    </PressableSurface>
  );
}

const styles = StyleSheet.create({
  button: { height: 44, paddingHorizontal: 18, justifyContent: 'center' },
  label: { fontSize: 15, position: 'relative' },
});
