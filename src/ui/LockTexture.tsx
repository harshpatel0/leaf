import { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const RING_GAP = 6.5;
const RING_COUNT = 18;
const POINTS = 56;

/** Small deterministic PRNG so an app's pattern is the same every render. */
function seeded(seedText: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) h = Math.imul(h ^ seedText.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Closed, smoothed loop through points on r(θ) - midpoint quadratic curves. */
function loopPath(cx: number, cy: number, radiusAt: (theta: number) => number): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < POINTS; i++) {
    const theta = (i / POINTS) * Math.PI * 2;
    const r = radiusAt(theta);
    pts.push([cx + r * Math.cos(theta), cy + r * Math.sin(theta)]);
  }
  const mid = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[POINTS - 1], pts[0]);
  let d = `M${start[0].toFixed(1)} ${start[1].toFixed(1)}`;
  for (let i = 0; i < POINTS; i++) {
    const p = pts[i];
    const m = mid(p, pts[(i + 1) % POINTS]);
    d += `Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${m[0].toFixed(1)} ${m[1].toFixed(1)}`;
  }
  return `${d}Z`;
}

/**
 * The locked-app look: accent fingerprint contour lines filling the tile.
 * Seeded by package name, so each app gets its own stable pattern. Fills its
 * parent (absolute), which should clip with `overflow: 'hidden'`.
 */
export const LockTexture = memo(function LockTexture({ seed, color }: { seed: string; color: string }) {
  const paths = useMemo(() => {
    const rand = seeded(seed);
    const cx = 25 + rand() * 50;
    const cy = 30 + rand() * 45;
    const phaseA = rand() * Math.PI * 2;
    const phaseB = rand() * Math.PI * 2;
    const wobble = 0.06 + rand() * 0.06;
    return Array.from({ length: RING_COUNT }, (_, ring) => {
      const base = 3 + ring * RING_GAP;
      // Outer rings wobble more, like a fingerprint's whorl opening out.
      const amp = wobble * (0.4 + ring / RING_COUNT);
      return loopPath(cx, cy, (t) => base * (1 + amp * Math.sin(3 * t + phaseA) + amp * 0.6 * Math.sin(5 * t + phaseB + ring * 0.3)));
    });
  }, [seed]);

  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
      {paths.map((d, i) => (
        <Path key={i} d={d} stroke={color} strokeWidth={1.1} strokeOpacity={0.75} fill="none" />
      ))}
    </Svg>
  );
});
