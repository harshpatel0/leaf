import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useUiStore } from "@/data/uiStore";
import { useColors } from "@/hooks/useColors";
import { useFontFamily } from "@/hooks/useFontFamily";
import { Sheet } from "@/ui/Sheet";
import { Slider } from "@/ui/Slider";
import { PressableSurface } from "@/ui/Surface";
import { getHapticsCapabilities, haptics } from "@/utils/haptics";

/** Save the dragged strength once the finger pauses this long (and on close). */
const SAVE_DEBOUNCE_MS = 250;
/** At most one preview tick this often while dragging. */
const PREVIEW_THROTTLE_MS = 70;

/**
 * Global haptic strength, with a live preview while dragging and what this
 * phone's motor can do. The slider moves a local value; the saved setting
 * (which every haptic and the MMKV store read) is debounced.
 */
export function HapticsSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const saved = useUiStore((state) => state.hapticStrength);
  const setSaved = useUiStore((state) => state.setHapticStrength);
  const [strength, setStrength] = useState(saved);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(saved);
  const lastPreview = useRef(0);

  // Re-sync when reopened.
  useEffect(() => {
    if (visible) {
      setStrength(useUiStore.getState().hapticStrength);
      latest.current = useUiStore.getState().hapticStrength;
    }
  }, [visible]);

  const flush = useCallback(() => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    if (latest.current !== useUiStore.getState().hapticStrength)
      setSaved(latest.current);
  }, [setSaved]);

  // Save whatever is pending when the sheet closes or unmounts.
  useEffect(() => {
    if (!visible) flush();
  }, [visible, flush]);
  useEffect(() => flush, [flush]);

  const onChange = (value: number) => {
    setStrength(value);
    latest.current = value;
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(flush, SAVE_DEBOUNCE_MS);
  };

  const onStep = (value: number) => {
    const now = Date.now();
    if (now - lastPreview.current < PREVIEW_THROTTLE_MS) return;
    lastPreview.current = now;
    haptics.preview(value);
  };
  const colors = useColors();
  const fonts = useFontFamily();
  const caps = getHapticsCapabilities();

  const motor = !caps.hasVibrator
    ? "This phone has no vibration motor."
    : caps.hasRichHaptics
      ? "Rich haptics supported"
      : caps.hasAmplitudeControl
        ? "Basic haptics"
        : "Simple motor";

  return (
    <Sheet visible={visible} onClose={onClose} title="Haptics">
      <View style={styles.body}>
        <View style={styles.labelRow}>
          <Text
            style={[
              styles.label,
              { color: colors.text, fontFamily: fonts.medium },
            ]}
          >
            Strength
          </Text>
          <Text
            style={[
              styles.valueText,
              { color: colors.textMuted, fontFamily: fonts.medium },
            ]}
          >
            {strength === 0 ? "Off" : `${Math.round(strength * 100)}%`}
          </Text>
        </View>
        <Slider value={strength} onChange={onChange} onStep={onStep} />
        <Text
          style={[
            styles.hint,
            { color: colors.textFaint, fontFamily: fonts.regular },
          ]}
        >
          {motor}
        </Text>

        <View style={styles.tests}>
          {(
            [
              ["Hover", haptics.hover],
              ["Collide", haptics.collide],
              ["Align", haptics.align],
              ["Step", haptics.step],
              ["Grow", haptics.grow],
              ["Success", haptics.success],
              ["Error", haptics.error],
              ["Expand", () => haptics.expand(3, 90)],
            ] as const
          ).map(([label, play]) => (
            <PressableSurface
              key={label}
              material="inset"
              radius={20}
              onPress={() => {
                flush();
                play();
              }}
              style={styles.test}
            >
              <Text
                style={[
                  styles.testLabel,
                  { color: colors.text, fontFamily: fonts.medium },
                ]}
              >
                {label}
              </Text>
            </PressableSurface>
          ))}
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 22,
    gap: 10,
    paddingBottom: 8,
  },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  label: {
    fontSize: 16,
  },
  valueText: {
    fontSize: 15,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
  },
  tests: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingTop: 8,
  },
  test: {
    flexGrow: 1,
    flexBasis: "22%",
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  testLabel: {
    fontSize: 14,
  },
});
