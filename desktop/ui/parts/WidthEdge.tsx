import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useColors';

import { elementOf } from './mouse';

/** For each press of an arrow key. */
const STEP = 24;
const EDGE = 18;

interface Props {
  side: 'left' | 'right';
  width: number;
  least: number;
  most: number;
  onDrag: (to: number) => void;
  onDrop: (to: number) => void;
  onCancel: () => void;
  onReset: () => void;
}

/** One side of something in the middle of the window. Drag it to make that wider; a double press puts it back. */
export function WidthEdge(props: Props) {
  const { side, width, least, most } = props;
  const colors = useColors();
  const ref = useRef<View>(null);
  const [near, setNear] = useState(false);
  const now = useRef(props);
  useEffect(() => {
    now.current = props;
  });
  useEffect(() => {
    const element = elementOf(ref);
    if (!element) return;
    const out = side === 'left' ? -1 : 1;
    let from: { x: number; width: number } | null = null;
    // It stays in the middle, so both sides move.
    const widthAt = (x: number) => (from ? from.width + (x - from.x) * out * 2 : 0);
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      event.preventDefault();
      element.setPointerCapture(event.pointerId);
      from = { x: event.clientX, width: now.current.width };
    };
    const move = (event: PointerEvent) => {
      if (from) now.current.onDrag(widthAt(event.clientX));
    };
    const up = (event: PointerEvent) => {
      // A press by itself isn't a choice of width.
      if (from && event.clientX !== from.x) now.current.onDrop(widthAt(event.clientX));
      from = null;
    };
    const cancel = () => {
      from = null;
      now.current.onCancel();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      now.current.onDrop(now.current.width + (event.key === 'ArrowRight' ? STEP : -STEP) * out);
    };
    const over = () => setNear(true);
    const away = () => setNear(false);
    const back = () => now.current.onReset();
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', cancel);
    element.addEventListener('pointerenter', over);
    element.addEventListener('pointerleave', away);
    element.addEventListener('dblclick', back);
    element.addEventListener('keydown', key);
    return () => {
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', cancel);
      element.removeEventListener('pointerenter', over);
      element.removeEventListener('pointerleave', away);
      element.removeEventListener('dblclick', back);
      element.removeEventListener('keydown', key);
    };
  }, [side]);
  return (
    <View
      ref={ref}
      {...({ tabIndex: 0 } as object)}
      role="separator"
      aria-label="Width"
      aria-valuenow={width}
      aria-valuemin={least}
      aria-valuemax={most}
      style={[styles.edge, side === 'left' ? styles.left : styles.right]}
    >
      <View style={[styles.grip, { backgroundColor: colors.text, opacity: near ? 0.8 : 0.3 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  edge: { position: 'absolute', top: 34, bottom: 34, width: EDGE, alignItems: 'center', justifyContent: 'center', cursor: 'ew-resize', touchAction: 'none' } as object,
  left: { left: -EDGE },
  right: { right: -EDGE },
  grip: { width: 4, height: 56, borderRadius: 2 },
});
