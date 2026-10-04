export const toKmh = (metresPerSecond: number) => metresPerSecond * 3.6;

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compassPoint = (degrees: number) => POINTS[Math.round(degrees / 45) % 8];

/**
 * How far in the map sits for a speed (km/h): close when standing still or walking, pulling out as you go
 * faster, but not far - about 17 at a walk, 15.9 at 30 km/h, 15.3 at 60, 14.7 at 100.
 */
export function zoomForSpeed(kmh: number): number {
  const z = 17.5 - 0.7 * Math.log2(1 + Math.max(0, kmh) / 8);
  return Math.max(14, Math.min(17.5, z));
}
