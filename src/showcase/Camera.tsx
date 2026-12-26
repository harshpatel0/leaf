import { createContext, useContext, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

/** Where the camera looks: a point on the thing being filmed (0 to 1 across and down) and how close. Zoom 1 is all of it. */
export interface Shot {
  x: number;
  y: number;
  zoom: number;
}
export const WHOLE: Shot = { x: 0.5, y: 0.5, zoom: 1 };

/** Lets a scene say where to look as it goes, when something moves from one end of the screen to the other. */
export const ShotContext = createContext<((shot: Shot) => void) | null>(null);

export function useShot({ x, y, zoom }: Shot) {
  const look = useContext(ShotContext);
  useEffect(() => look?.({ x, y, zoom }), [look, x, y, zoom]);
}

const MOVE_MS = 950;
/** Eases away and settles, like someone moving a phone closer. */
const MOVE = Easing.bezier(0.45, 0, 0.15, 1);

/** How far to slide so `focus` sits in the middle, without showing past the edge of the thing once it fills the view. */
function slide(focus: number, size: number, zoom: number, view: number): number {
  'worklet';
  const scaled = size * zoom;
  const wanted = (0.5 - focus) * scaled;
  const most = Math.max(0, (scaled - view) / 2);
  return Math.min(most, Math.max(-most, wanted));
}

/**
 * Films what's inside it: `width` × `height` in the middle of a `viewWidth` × `viewHeight` view, moving between shots.
 * With motion turned down in Android, it holds still on the whole thing.
 */
export function Camera({
  shot,
  width,
  height,
  viewWidth,
  viewHeight,
  edge = 'cut',
  children,
}: {
  shot: Shot;
  width: number;
  height: number;
  viewWidth: number;
  viewHeight: number;
  /** What happens past the view: cut off, cut off with round corners, or let show (when something else covers it). */
  edge?: 'cut' | 'round' | 'show';
  children: React.ReactNode;
}) {
  const calm = useReducedMotion();
  const to = calm ? WHOLE : shot;
  const x = useSharedValue(to.x);
  const y = useSharedValue(to.y);
  const zoom = useSharedValue(to.zoom);
  useEffect(() => {
    const move = { duration: MOVE_MS, easing: MOVE };
    x.value = withTiming(to.x, move);
    y.value = withTiming(to.y, move);
    zoom.value = withTiming(to.zoom, move);
  }, [to.x, to.y, to.zoom, x, y, zoom]);
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: slide(x.value, width, zoom.value, viewWidth) },
      { translateY: slide(y.value, height, zoom.value, viewHeight) },
      { scale: zoom.value },
    ],
  }));
  return (
    <View style={[styles.view, edge === 'show' ? null : styles.cut, edge === 'round' ? styles.round : null, { width: viewWidth, height: viewHeight }]}>
      <Animated.View style={[{ width, height }, style]}>{children}</Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  view: { alignItems: 'center', justifyContent: 'center' },
  cut: { overflow: 'hidden' },
  round: { borderRadius: 30 },
});
