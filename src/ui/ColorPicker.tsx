import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';
import { clamp01 } from '@/utils/formatTime';
import { createStyles } from '@/ui/styles';

const PAD_HEIGHT = 170;
const HUE_HEIGHT = 30;
const KNOB = 24;

type Hsv = { h: number; s: number; v: number };

function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  const hex = (x: number) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${hex(f(5))}${hex(f(3))}${hex(f(1))}`.toUpperCase();
}

function hexToHsv(hex: string): Hsv | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const n = parseInt(match[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: h * 60, s: max === 0 ? 0 : d / max, v: max };
}

/** The accent is applied once the finger has paused this long (or lifted) - not on every move. */
const COMMIT_DEBOUNCE_MS = 80;

const HUE_STOPS = [0, 60, 120, 180, 240, 300, 360];

/**
 * A colour picker: a saturation / brightness pad, a hue bar and a hex field.
 * The picker itself moves live, but `onChange` (`#RRGGBB`) fires debounced -
 * after a pause while dragging, and at once on lifting the finger - so the app
 * isn't repainted with every colour passed on the way. Follows `value` when
 * it's changed from outside.
 */
export function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value) ?? { h: 70, s: 0.77, v: 1 });
  const [hexText, setHexText] = useState(value.toUpperCase());
  const [padWidth, setPadWidth] = useState(0);
  const [barWidth, setBarWidth] = useState(0);
  const lastEmitted = useRef(value.toUpperCase());
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(value.toUpperCase());
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const commit = useCallback(() => {
    if (commitTimer.current) clearTimeout(commitTimer.current);
    commitTimer.current = null;
    if (latest.current === lastEmitted.current) return;
    lastEmitted.current = latest.current;
    onChangeRef.current(latest.current);
  }, []);
  // Whatever is pending when the picker goes away still lands.
  useEffect(() => commit, [commit]);

  // A preset (or anything else) changed the accent: follow it. Our own emits are ignored.
  useEffect(() => {
    if (value.toUpperCase() === lastEmitted.current) return;
    const next = hexToHsv(value);
    if (next) {
      setHsv(next);
      setHexText(value.toUpperCase());
      lastEmitted.current = value.toUpperCase();
      latest.current = value.toUpperCase();
    }
  }, [value]);

  const preview = (next: Hsv) => {
    setHsv(next);
    const hex = hsvToHex(next);
    latest.current = hex;
    setHexText(hex);
    if (commitTimer.current) clearTimeout(commitTimer.current);
    commitTimer.current = setTimeout(commit, COMMIT_DEBOUNCE_MS);
  };

  const fromPad = (x: number, y: number) => preview({ ...hsv, s: clamp01(x / padWidth), v: 1 - clamp01(y / PAD_HEIGHT) });
  const fromBar = (x: number) => preview({ ...hsv, h: clamp01(x / barWidth) * 360 });

  const padGesture = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((e) => fromPad(e.x, e.y))
    .onUpdate((e) => fromPad(e.x, e.y))
    .onFinalize(commit);

  const hueGesture = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((e) => fromBar(e.x))
    .onUpdate((e) => fromBar(e.x))
    .onFinalize(commit);

  const hueColor = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  const current = hsvToHex(hsv);

  return (
    <View style={styles.wrap}>
      <GestureDetector gesture={padGesture}>
        <View style={styles.pad} onLayout={(e: LayoutChangeEvent) => setPadWidth(e.nativeEvent.layout.width)}>
          <View style={styles.clip}>
            <Svg width="100%" height={PAD_HEIGHT}>
              <Defs>
                <LinearGradient id="cpSat" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#FFFFFF" />
                  <Stop offset="1" stopColor={hueColor} />
                </LinearGradient>
                <LinearGradient id="cpVal" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#000000" stopOpacity="0" />
                  <Stop offset="1" stopColor="#000000" stopOpacity="1" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height={PAD_HEIGHT} fill="url(#cpSat)" />
              <Rect x="0" y="0" width="100%" height={PAD_HEIGHT} fill="url(#cpVal)" />
            </Svg>
          </View>
          <View
            pointerEvents="none"
            style={[
              styles.knob,
              { left: hsv.s * padWidth - KNOB / 2, top: (1 - hsv.v) * PAD_HEIGHT - KNOB / 2, backgroundColor: current },
            ]}
          />
        </View>
      </GestureDetector>

      <GestureDetector gesture={hueGesture}>
        <View style={styles.hue} onLayout={(e: LayoutChangeEvent) => setBarWidth(e.nativeEvent.layout.width)}>
          <View style={styles.clip}>
            <Svg width="100%" height={HUE_HEIGHT}>
              <Defs>
                <LinearGradient id="cpHue" x1="0" y1="0" x2="1" y2="0">
                  {HUE_STOPS.map((h) => (
                    <Stop key={h} offset={h / 360} stopColor={hsvToHex({ h: h % 360, s: 1, v: 1 })} />
                  ))}
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height={HUE_HEIGHT} fill="url(#cpHue)" />
            </Svg>
          </View>
          <View
            pointerEvents="none"
            style={[
              styles.knob,
              { left: (hsv.h / 360) * barWidth - KNOB / 2, top: (HUE_HEIGHT - KNOB) / 2, backgroundColor: hueColor },
            ]}
          />
        </View>
      </GestureDetector>

      <Surface material="inset" radius={17} style={styles.field}>
        <View style={[styles.preview, { backgroundColor: current }]} />
        <TextInput
          value={hexText}
          onChangeText={(text) => {
            setHexText(text);
            const next = hexToHsv(text);
            if (next) preview(next);
          }}
          onBlur={() => {
            commit();
            setHexText(current);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={7}
          placeholder="#RRGGBB"
          placeholderTextColor={colors.textFaint}
          style={[styles.input, { color: colors.text, fontFamily: fonts.medium }]}
        />
      </Surface>
    </View>
  );
}

const styles = createStyles({
  wrap: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 14,
  },
  pad: {
    height: PAD_HEIGHT,
  },
  hue: {
    height: HUE_HEIGHT,
  },
  clip: {
    ...StyleSheet.absoluteFill as object,
    borderRadius: 16,
    overflow: 'hidden',
  },
  knob: {
    position: 'absolute',
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  field: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 12,
  },
  preview: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  input: {
    flex: 1,
    fontSize: 15,
    padding: 0,
  },
});
