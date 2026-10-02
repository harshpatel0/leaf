import { useMemo, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { usePagerGesture } from '@/context/PagerGestureContext';
import { useCardGesture } from '@/root/CardGestureContext';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

const PAD_X = 8;
const PAD_TOP = 36;
const PAD_BOTTOM = 10;

interface TempChartProps {
  values: number[];
  /** Point shown before any scrubbing (e.g. the current hour). */
  initialIndex: number;
  /** Two lines describing a point, shown top-left while it's selected. */
  describe: (index: number) => [string, string];
  /** Dashed divider before this index, labelled `dividerLabels` either side (e.g. today | tomorrow). */
  dividerIndex?: number;
  dividerLabels?: [string, string];
  /** Labels under the curve at given indexes (week mode's day names). */
  axisLabels?: { index: number; text: string }[];
  height?: number;
}

/** Catmull-Rom through the points, as cubic Béziers - a smooth curve that passes every point. */
function smoothPath(points: [number, number][]): string {
  if (points.length === 0) return '';
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/**
 * Ratio's interactive temperature curve: a single smooth line with an accent
 * dot. Drag (or tap) along it to scrub; the readout follows the dot.
 */
export function TempChart({
  values,
  initialIndex,
  describe,
  dividerIndex,
  dividerLabels,
  axisLabels,
  height = 150,
}: TempChartProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const pagerGesture = usePagerGesture();
  const cardGesture = useCardGesture();
  const [width, setWidth] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const index = Math.min(values.length - 1, Math.max(0, scrub ?? initialIndex));

  const axisSpace = axisLabels ? 18 : 0;
  const plotBottom = height - PAD_BOTTOM - axisSpace;

  const { points, path } = useMemo(() => {
    if (width === 0 || values.length < 2) return { points: [] as [number, number][], path: '' };
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const step = (width - 2 * PAD_X) / (values.length - 1);
    const pts = values.map((v, i): [number, number] => [PAD_X + i * step, PAD_TOP + ((max - v) / span) * (plotBottom - PAD_TOP)]);
    return { points: pts, path: smoothPath(pts) };
  }, [values, width, plotBottom]);

  const indexAt = (x: number) => {
    if (values.length < 2 || width === 0) return 0;
    const step = (width - 2 * PAD_X) / (values.length - 1);
    return Math.round((x - PAD_X) / step);
  };

  let pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .onBegin((e) => setScrub(indexAt(e.x)))
    .onUpdate((e) => setScrub(indexAt(e.x)));
  // Dragging along the curve scrubs it: never pages, never opens the card's actions.
  if (pagerGesture) pan = pan.blocksExternalGesture(pagerGesture);
  if (cardGesture) pan = pan.blocksExternalGesture(cardGesture);
  const tap = Gesture.Tap()
    .runOnJS(true)
    .onEnd((e) => setScrub(indexAt(e.x)));
  const gesture = Gesture.Race(pan, tap);

  const [line1, line2] = describe(index);
  const dot = points[index];
  const dividerX = dividerIndex !== undefined && points[dividerIndex] ? points[dividerIndex][0] : null;

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ height }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            {dividerX !== null ? (
              <Line x1={dividerX} x2={dividerX} y1={4} y2={plotBottom} stroke={colors.textFaint} strokeWidth={1} strokeDasharray="3 4" />
            ) : null}
            <Path d={path} stroke={colors.text} strokeWidth={2.2} fill="none" strokeLinecap="round" />
            {dot ? (
              <>
                <Line x1={dot[0]} x2={dot[0]} y1={dot[1]} y2={plotBottom} stroke={colors.accent} strokeOpacity={0.35} strokeWidth={1} />
                <Circle cx={dot[0]} cy={dot[1]} r={6} fill={colors.accent} />
              </>
            ) : null}
          </Svg>
        ) : null}

        <View style={styles.readout} pointerEvents="none">
          <Text style={[styles.readoutMain, { color: colors.text, fontFamily: fonts.semibold }]}>{line1}</Text>
          <Text style={[styles.readoutSub, { color: colors.textFaint, fontFamily: fonts.regular }]}>{line2}</Text>
        </View>

        {dividerX !== null && dividerLabels ? (
          <>
            <Text
              pointerEvents="none"
              style={[styles.dividerLabel, { right: width - dividerX + 6, color: colors.textFaint, fontFamily: fonts.regular }]}
            >
              {dividerLabels[0]}
            </Text>
            <Text
              pointerEvents="none"
              style={[styles.dividerLabel, { left: dividerX + 6, color: colors.textFaint, fontFamily: fonts.regular }]}
            >
              {dividerLabels[1]}
            </Text>
          </>
        ) : null}

        {axisLabels && points.length > 0
          ? axisLabels.map(({ index: i, text }) =>
              points[i] ? (
                <Text
                  key={i}
                  pointerEvents="none"
                  style={[
                    styles.axisLabel,
                    { left: points[i][0] - 20, color: i === index ? colors.accentText : colors.textFaint, fontFamily: fonts.medium },
                  ]}
                >
                  {text}
                </Text>
              ) : null,
            )
          : null}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  readout: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  readoutMain: {
    fontSize: 12,
  },
  readoutSub: {
    fontSize: 11,
  },
  dividerLabel: {
    position: 'absolute',
    top: 2,
    fontSize: 10,
  },
  axisLabel: {
    position: 'absolute',
    bottom: 0,
    width: 40,
    textAlign: 'center',
    fontSize: 10,
  },
});
