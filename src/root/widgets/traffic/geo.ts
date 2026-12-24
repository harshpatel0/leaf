/** Small geometry helpers for the Traffic card: [lat, lon] points, simplifying and splitting routes. */

export type LatLon = [number, number];

/** How bad the traffic is on a stretch: 0 free-flowing, 1 a little slow, 2 slow, 3 jammed / closed. */
export type Level = 0 | 1 | 2 | 3;

/** A stretch of road drawn in one colour. */
export interface Run {
  level: Level;
  pts: LatLon[];
}

/** Metres between two points (haversine). */
export function distanceM([lat1, lon1]: LatLon, [lat2, lon2]: LatLon): number {
  const r = 6_371_000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

/** Douglas–Peucker in degrees: drops points that don't change the shape by more than `tolerance`. */
export function simplify(pts: LatLon[], tolerance = 0.00008): LatLon[] {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ay, ax] = pts[a];
    const [by, bx] = pts[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1;
    let worstD = tolerance;
    for (let i = a + 1; i < b; i++) {
      const [py, px] = pts[i];
      // From the stretch itself, not the endless line through it: a road driven out and back lies along that line.
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d > worstD) {
        worst = i;
        worstD = d;
      }
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Splits a route into runs of equal traffic level (one level per point), each simplified. */
export function toRuns(pts: LatLon[], levels: Level[]): Run[] {
  const runs: Run[] = [];
  let start = 0;
  for (let i = 1; i <= pts.length; i++) {
    if (i === pts.length || levels[i] !== levels[start]) {
      // Each run ends where the next begins, so the line has no gaps.
      const slice = pts.slice(start, Math.min(pts.length, i + 1));
      if (slice.length > 1) runs.push({ level: levels[start], pts: simplify(slice) });
      start = i;
    }
  }
  return runs;
}

/** The point `fraction` of the way along a route, by distance. */
export function pointAlong(pts: LatLon[], fraction: number): LatLon {
  if (pts.length === 0) return [0, 0];
  const steps = pts.slice(1).map((p, i) => distanceM(pts[i], p));
  const target = steps.reduce((a, b) => a + b, 0) * fraction;
  let walked = 0;
  for (let i = 0; i < steps.length; i++) {
    if (walked + steps[i] >= target) {
      const t = steps[i] > 0 ? (target - walked) / steps[i] : 0;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
    }
    walked += steps[i];
  }
  return pts[pts.length - 1];
}

/** Google's encoded polyline (precision 5) → points. */
export function decodePolyline(encoded: string): LatLon[] {
  const pts: LatLon[] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  while (index < encoded.length) {
    for (const axis of [0, 1]) {
      let shift = 0;
      let result = 0;
      let byte: number;
      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta;
      else lon += delta;
    }
    pts.push([lat / 1e5, lon / 1e5]);
  }
  return pts;
}

/** A box `radiusM` around a point, as [south, west, north, east]. */
export function boxAround([lat, lon]: LatLon, radiusM: number): [number, number, number, number] {
  const dLat = radiusM / 111_320;
  const dLon = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));
  return [lat - dLat, lon - dLon, lat + dLat, lon + dLon];
}
