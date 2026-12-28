import { StyleSheet, Switch, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.all}>
      <Text style={[styles.label, { color: colors.text, fontFamily: fonts.medium }]}>{label}</Text>
      <Switch value={on} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({
  all: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { flex: 1, minWidth: 0, fontSize: 14 },
});
