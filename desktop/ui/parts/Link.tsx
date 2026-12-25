import { Pressable, StyleSheet, Text } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

/** A small button that's only its words. */
export function Link({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={styles.link}>
      <Text style={[styles.label, { color: colors.accentText, fontFamily: fonts.semibold }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({ link: { paddingHorizontal: 6, paddingVertical: 4 }, label: { fontSize: 14 } });
