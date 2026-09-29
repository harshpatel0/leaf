import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ACCENT_PRESETS, inkFor } from '@/consts/colors';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Sheet } from '@/ui/Sheet';
import { haptics } from '@/utils/haptics';

/** Accent picker: a 4-column grid of named swatches. Picking applies live and closes. */
export function AccentSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();

  return (
    <Sheet visible={visible} onClose={onClose} title="Accent">
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Used only for notifications, what’s selected, Highlight and Marker tiles, and “now” in charts.
      </Text>
      <AccentGrid onPicked={onClose} />
    </Sheet>
  );
}

/** The swatches themselves — shared by the sheet and onboarding. Applies live. */
export function AccentGrid({ onPicked }: { onPicked?: () => void }) {
  const accent = useUiStore((state) => state.accent);
  const setAccent = useUiStore((state) => state.setAccent);
  const colors = useColors();
  const fonts = useFontFamily();

  return (
      <View style={styles.grid}>
        {ACCENT_PRESETS.map((preset) => {
          const swatch = preset.value;
          const selected = swatch.toLowerCase() === accent.toLowerCase();
          return (
            <Pressable
              key={preset.value}
              accessibilityLabel={preset.name}
              onPress={() => {
                haptics.select();
                setAccent(preset.value);
                onPicked?.();
              }}
              style={styles.cell}
            >
              <View style={[styles.ring, { borderColor: selected ? colors.text : 'transparent' }]}>
                <View style={[styles.fill, { backgroundColor: swatch }]}>
                  {selected ? <Check size={20} color={inkFor(preset.value)} strokeWidth={3} /> : null}
                </View>
              </View>
              <Text style={[styles.name, { color: selected ? colors.text : colors.textMuted, fontFamily: fonts.medium }]}>
                {preset.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
  );
}

const styles = StyleSheet.create({
  hint: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: 28,
    paddingBottom: 16,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
    rowGap: 18,
    paddingBottom: 8,
  },
  cell: {
    width: '25%',
    alignItems: 'center',
    gap: 8,
  },
  ring: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 2,
    padding: 4,
  },
  fill: {
    flex: 1,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    fontSize: 13,
  },
});
