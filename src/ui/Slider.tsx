import { useRef, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { useColors } from '@/hooks/useColors';
import { Surface } from '@/ui/Surface';
import { createStyles } from '@/ui/styles';

const TRACK_HEIGHT = 30;
const KNOB = 22;

interface SliderProps {
  /** 0–1 */
  value: number;
  onChange: (value: number) => void;
  /** Called at each `steps` boundary crossed while dragging - e.g. to preview a haptic. */
  onStep?: (value: number) => void;
  steps?: number;
}

/**
 * A chunky pill slider on the base Surface: inset track, accent fill, knob.
 * Tap or drag anywhere along it.
 */
export function Slider({ value, onChange, onStep, steps = 10 }: SliderProps) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const lastStep = useRef(Math.round(value * steps));

  const setFromX = (x: number) => {
    if (width <= 0) return;
    const usable = width - KNOB;
    const next = Math.min(1, Math.max(0, (x - KNOB / 2) / usable));
    const rounded = Math.round(next * 100) / 100;
    onChange(rounded);
    const step = Math.round(rounded * steps);
    if (step !== lastStep.current) {
      lastStep.current = step;
      onStep?.(rounded);
    }
  };

  const gesture = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((e) => setFromX(e.x))
    .onUpdate((e) => setFromX(e.x));

  const knobLeft = (width - KNOB) * value;

  return (
    <GestureDetector gesture={gesture}>
      <View style={styles.hit} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        <Surface material="inset" radius={TRACK_HEIGHT / 2} style={styles.track}>
          <View style={[styles.fill, { width: knobLeft + KNOB + 4, backgroundColor: colors.accent }]} />
        </Surface>
        <View style={[styles.knob, { left: knobLeft, backgroundColor: colors.accentInk, borderColor: colors.accent }]} />
      </View>
    </GestureDetector>
  );
}

const styles = createStyles({
  hit: {
    height: 44,
    justifyContent: 'center',
  },
  track: {
    height: TRACK_HEIGHT,
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: TRACK_HEIGHT / 2,
  },
  knob: {
    position: 'absolute',
    top: (44 - KNOB) / 2,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    borderWidth: 4,
  },
});
