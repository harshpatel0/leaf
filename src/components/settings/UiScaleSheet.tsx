import { useEffect, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { reloadAppAsync } from "expo";

import { MAX_UI_SCALE, MIN_UI_SCALE, useUiStore } from "@/data/uiStore";
import { useColors } from "@/hooks/useColors";
import { useFontFamily } from "@/hooks/useFontFamily";
import { restartApp, setUiScale } from "@/native/apps";
import { Sheet } from "@/ui/Sheet";
import { Slider } from "@/ui/Slider";
import { PressableSurface } from "@/ui/Surface";

const toSlider = (scale: number) => (scale - MIN_UI_SCALE) / (MAX_UI_SCALE - MIN_UI_SCALE);
const fromSlider = (value: number) => MIN_UI_SCALE + value * (MAX_UI_SCALE - MIN_UI_SCALE);
const percent = (scale: number) => `${Math.round(scale * 100)}%`;

/**
 * How big Leaf draws everything: 100% is normal, less fits more on screen, more makes it all larger. It is the phone's own
 * display density for Leaf alone, so text, tiles and gaps scale together. Applied by restarting Leaf.
 */
export function UiScaleSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const saved = useUiStore((state) => state.uiScale);
  const [scale, setScale] = useState(saved);

  useEffect(() => {
    if (visible) setScale(useUiStore.getState().uiScale);
  }, [visible]);

  const change = (value: number) => setScale(Math.round(fromSlider(value) * 20) / 20);
  const step = (by: number) => setScale((now) => Math.min(MAX_UI_SCALE, Math.max(MIN_UI_SCALE, Math.round((now + by) * 20) / 20)));

  const apply = () => {
    useUiStore.getState().setUiScale(scale);
    setUiScale(useUiStore.getState().uiScale);
    Alert.alert("Restart Leaf?", "Leaf closes and opens again at the new size. Your setup stays as it is.", [
      { text: "Later", style: "cancel", onPress: onClose },
      {
        text: "Restart",
        onPress: () => {
          if (!restartApp()) void reloadAppAsync("UI scale changed").catch(() => {});
        },
      },
    ]);
  };

  const changed = Math.abs(scale - saved) > 0.001;

  return (
    <Sheet visible={visible} onClose={onClose} title="UI scale">
      <View style={styles.body}>
        <View style={styles.labelRow}>
          <Text style={[styles.label, { color: colors.text, fontFamily: fonts.medium }]}>Size</Text>
          <Text style={[styles.valueText, { color: colors.textMuted, fontFamily: fonts.medium }]}>{percent(scale)}</Text>
        </View>
        <Slider value={toSlider(scale)} onChange={change} steps={16} />
        <View style={styles.buttons}>
          <PressableSurface material="inset" radius={20} onPress={() => step(-0.05)} style={styles.button}>
            <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Smaller</Text>
          </PressableSurface>
          <PressableSurface material="inset" radius={20} onPress={() => setScale(1)} style={styles.button}>
            <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>100%</Text>
          </PressableSurface>
          <PressableSurface material="inset" radius={20} onPress={() => step(0.05)} style={styles.button}>
            <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Larger</Text>
          </PressableSurface>
        </View>
        <PressableSurface
          material="accent"
          radius={24}
          onPress={changed ? apply : onClose}
          style={styles.apply}
        >
          <Text style={[styles.applyLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]}>{changed ? "Apply and restart" : "Done"}</Text>
        </PressableSurface>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 22, gap: 12, paddingBottom: 8 },
  labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  label: { fontSize: 16 },
  valueText: { fontSize: 15 },
  buttons: { flexDirection: "row", gap: 8 },
  button: { flex: 1, height: 40, alignItems: "center", justifyContent: "center" },
  buttonLabel: { fontSize: 14 },
  apply: { height: 48, alignItems: "center", justifyContent: "center", marginTop: 4 },
  applyLabel: { fontSize: 15 },
});
