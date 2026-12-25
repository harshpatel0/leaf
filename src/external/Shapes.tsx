import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { usePagerGesture } from '@/context/PagerGestureContext';
import type { Part, Size } from '@/external/format';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useCardGesture } from '@/root/CardGestureContext';
import { haptics } from '@/utils/haptics';

/** The drawn parts of an external card: charts, rings and the slider's track. */

const CHART_HEIGHT: Record<Size, number> = { small: 48, medium: 96, large: 160 };
const PAD = 4;
/** More labels than this under a chart run into each other. */
const MOST_LABELS = 7;

type ChartPart = Extract<Part, { type: 'chart' }>;

export function Chart({ part, color }: { part: ChartPart; color: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [width, setWidth] = useState(0);
  const { values, min, max, labels } = part;
  const height = CHART_HEIGHT[part.size];
  // All the same: a line through the middle, not along the bottom.
  const y = (value: number) => (max === min ? height / 2 : PAD + (height - 2 * PAD) * (1 - (value - min) / (max - min)));
  const slot = width / values.length;
  const x = (i: number) => (part.chart === 'bars' ? slot * (i + 0.5) : values.length === 1 ? width / 2 : PAD + ((width - 2 * PAD) * i) / (values.length - 1));
  const line = values.map((value, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(value).toFixed(1)}`).join('');
  const every = Math.ceil(labels.length / MOST_LABELS);
  return (
    <View
      style={styles.stretch}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={part.alt ?? `Chart, from ${values[0]} to ${values[values.length - 1]}`}
    >
      <View style={{ height }}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            {part.chart === 'bars' ? (
              values.map((value, i) => {
                const top = Math.min(y(value), y(0));
                const bar = Math.min(28, slot * 0.7);
                return <Rect key={i} x={x(i) - bar / 2} y={top} width={bar} height={Math.max(1.5, Math.abs(y(value) - y(0)))} rx={Math.min(5, bar / 3)} fill={color} />;
              })
            ) : (
              <>
                <Path d={`${line}L${x(values.length - 1).toFixed(1)} ${height}L${x(0).toFixed(1)} ${height}Z`} fill={color} fillOpacity={0.14} />
                <Path d={line} stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" fill="none" />
                <Circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={3.5} fill={color} />
              </>
            )}
          </Svg>
        ) : null}
      </View>
      {labels.length > 0 ? (
        <View style={styles.labels}>
          {labels.map((label, i) => {
            if (width === 0 || i % every !== 0) return null;
            const room = (width / labels.length) * every;
            // Kept inside the card at both ends.
            const left = Math.min(width - room, Math.max(0, x(i) - room / 2));
            const align = part.chart === 'line' && left === 0 ? 'left' : part.chart === 'line' && left === width - room ? 'right' : 'center';
            return (
              <Text key={i} numberOfLines={1} style={[styles.label, { left, width: room, textAlign: align, color: colors.textMuted, fontFamily: fonts.regular }]}>
                {label}
              </Text>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const RING: Record<Size, { size: number; stroke: number; font: number }> = {
  small: { size: 44, stroke: 5, font: 11.5 },
  medium: { size: 72, stroke: 7, font: 16 },
  large: { size: 116, stroke: 10, font: 26 },
};

export function Ring({ part, color }: { part: Extract<Part, { type: 'ring' }>; color: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { size, stroke, font } = RING[part.size];
  const radius = (size - stroke) / 2;
  const round = 2 * Math.PI * radius;
  const middle = size / 2;
  return (
    <View
      style={styles.ring}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={part.label ?? part.text ?? undefined}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(part.value * 100) }}
    >
      <View style={[styles.ringBox, { width: size, height: size }]}>
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Circle cx={middle} cy={middle} r={radius} stroke={colors.borderStrong} strokeWidth={stroke} fill="none" />
          {part.value > 0 ? (
            <Circle cx={middle} cy={middle} r={radius} stroke={color} strokeWidth={stroke} strokeLinecap="round" fill="none" strokeDasharray={`${round * part.value} ${round}`} transform={`rotate(-90 ${middle} ${middle})`} />
          ) : null}
        </Svg>
        {part.text ? (
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ maxWidth: size - 2 * stroke - 6, fontSize: font, color: colors.text, fontFamily: fonts.bold }}>
            {part.text}
          </Text>
        ) : null}
      </View>
      {part.label ? (
        <Text numberOfLines={1} style={[styles.label, styles.ringLabel, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          {part.label}
        </Text>
      ) : null}
    </View>
  );
}

const KNOB = 22;

/** Only a sideways drag or a tap moves it, so scrolling past it on Root doesn't, and dragging it doesn't turn the page. */
export function SliderTrack({ value, min, max, step, off, onMove, onDone }: { value: number; min: number; max: number; step: number; off: boolean; onMove: (value: number) => void; onDone: (value: number) => void }) {
  const colors = useColors();
  const pager = usePagerGesture();
  const card = useCardGesture();
  const [width, setWidth] = useState(0);

  const at = (x: number) => onStep(min + Math.min(1, Math.max(0, (x - KNOB / 2) / Math.max(1, width - KNOB))) * (max - min), min, max, step);
  let drag = Gesture.Pan()
    .runOnJS(true)
    .enabled(!off)
    .activeOffsetX([-6, 6])
    .failOffsetY([-10, 10])
    .onUpdate((e) => {
      const next = at(e.x);
      if (next !== value) {
        haptics.step();
        onMove(next);
      }
    })
    .onEnd((e) => onDone(at(e.x)));
  for (const outer of [pager, card]) if (outer) drag = drag.blocksExternalGesture(outer);
  const tap = Gesture.Tap()
    .runOnJS(true)
    .enabled(!off)
    .onEnd((e, worked) => {
      if (worked) onDone(at(e.x));
    });
  const left = (width - KNOB) * ((value - min) / (max - min));
  return (
    <GestureDetector gesture={Gesture.Exclusive(drag, tap)}>
      <View style={styles.slider} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <View style={[styles.track, { backgroundColor: colors.borderStrong }]}>
          <View style={{ width: left + KNOB / 2, height: '100%', backgroundColor: colors.accent }} />
        </View>
        <View style={[styles.knob, { left, backgroundColor: colors.accent, borderColor: colors.accentInk }]} />
      </View>
    </GestureDetector>
  );
}

/** The nearest step from `min`, without the stray digits of adding up tenths (0.30000000000000004). */
export function onStep(value: number, min: number, max: number, step: number): number {
  const near = min + Math.round((value - min) / step) * step;
  return Number(Math.min(max, Math.max(min, near)).toFixed(6));
}

const styles = StyleSheet.create({
  stretch: { alignSelf: 'stretch' },
  labels: { height: 17, marginTop: 3 },
  label: { position: 'absolute', fontSize: 11.5, lineHeight: 16 },
  ring: { alignItems: 'center', alignSelf: 'flex-start', gap: 4 },
  ringBox: { alignItems: 'center', justifyContent: 'center' },
  ringLabel: { position: 'relative' },
  slider: { height: 36, justifyContent: 'center', alignSelf: 'stretch' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  knob: { position: 'absolute', width: KNOB, height: KNOB, borderRadius: KNOB / 2, borderWidth: 3 },
});
