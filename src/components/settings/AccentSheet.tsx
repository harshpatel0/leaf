import { Check, Pipette } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ACCENT_PRESETS, inkFor } from '@/consts/colors';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { DemoStage } from '@/showcase/DemoStage';
import { ColorPicker } from '@/ui/ColorPicker';
import { Sheet } from '@/ui/Sheet';
import { haptics } from '@/utils/haptics';

/** Accent picker: a 4-column grid of named swatches. Picking applies live, on the small phone above too. */
export function AccentSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();

  return (
    <Sheet visible={visible} onClose={onClose} title="Accent" above={(height) => <DemoStage demo="home" height={height} />}>
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Used only for notifications, what’s selected, Highlight and Marker tiles, and “now” in charts.
      </Text>
      <AccentGrid />
    </Sheet>
  );
}

/** The swatches, plus a Custom one that opens a colour picker - shared by the sheet and onboarding. Applies live. */
export function AccentGrid({ onPicked }: { onPicked?: () => void }) {
  const accent = useUiStore((state) => state.accent);
  const setAccent = useUiStore((state) => state.setAccent);
  const colors = useColors();
  const fonts = useFontFamily();
  const isPreset = ACCENT_PRESETS.some((preset) => preset.value.toLowerCase() === accent.toLowerCase());
  const [customOpen, setCustomOpen] = useState(!isPreset);

  return (
    <>
      <View style={styles.grid}>
        {ACCENT_PRESETS.map((preset) => {
          const swatch = preset.value;
          const selected = swatch.toLowerCase() === accent.toLowerCase();
          return (
            <Pressable
              key={preset.value}
              accessibilityLabel={preset.name}
              onPress={() => {
                haptics.step();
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
        <Pressable
          accessibilityLabel="Custom colour"
          onPress={() => {
            haptics.step();
            setCustomOpen((open) => !open);
          }}
          style={styles.cell}
        >
          <View style={[styles.ring, { borderColor: !isPreset ? colors.text : 'transparent' }]}>
            <View style={[styles.fill, { backgroundColor: isPreset ? colors.surfaceElevated : accent }]}>
              {!isPreset ? (
                <Check size={20} color={inkFor(accent)} strokeWidth={3} />
              ) : (
                <Pipette size={20} color={colors.textMuted} />
              )}
            </View>
          </View>
          <Text style={[styles.name, { color: !isPreset ? colors.text : colors.textMuted, fontFamily: fonts.medium }]}>Custom</Text>
        </Pressable>
      </View>
      {customOpen ? <ColorPicker value={accent} onChange={setAccent} /> : null}
    </>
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
