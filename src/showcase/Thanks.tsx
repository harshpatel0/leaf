import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CreditRow, useCreditsStore } from '@/components/CreditsSheet';
import { DEMO_PHOTOGRAPHERS, TOUR_CREDITS } from '@/consts/credits';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

/** The end of the tour: whose work was in it. */
export function Thanks() {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.fill}>
      <Surface material="card" radius={26} style={styles.card}>
        {TOUR_CREDITS.map((credit) => (
          <CreditRow key={credit.title} credit={credit} />
        ))}
        <Pressable onPress={() => useCreditsStore.getState().setOpen(true)} hitSlop={10} accessibilityRole="button">
          <Text style={[styles.all, { color: colors.accentText, fontFamily: fonts.bold }]}>{`${DEMO_PHOTOGRAPHERS.length} photographers, and everyone else`}</Text>
        </Pressable>
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'center', paddingHorizontal: 22 },
  card: { padding: 22, gap: 20 },
  all: { fontSize: 15 },
});
