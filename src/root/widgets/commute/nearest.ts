import type { StopTimetable } from '@/native/transit';
import { LINE_STATIONS } from '@/root/widgets/commute/lineData';
import { key } from '@/root/widgets/commute/railGeometry';
import { RAIL_LINES } from '@/root/widgets/commute/railLines';
import type { CommuteStop } from '@/root/widgets/commute/store';
import { distanceM, type LatLon } from '@/root/widgets/traffic/geo';

/** Where a stop is: a station from the line table, a bus stop from its timetable extract (null while that's unknown). */
export function stopPoint(stop: CommuteStop, buses: Record<string, StopTimetable | null>): LatLon | null {
  if (stop.kind === 'train') {
    const at = (LINE_STATIONS[stop.line] ?? []).findIndex((s) => key(s) === key(stop.station));
    return RAIL_LINES[stop.line]?.stations[at] ?? null;
  }
  const table = buses[stop.stopId];
  return table?.lat && table.lon ? [table.lat, table.lon] : null;
}

/**
 * The id of whichever of `stops` is closest to `at` - the card's own stops, not just any station. A primitive, so a
 * store selector can watch it and the card re-draws only when the closest one changes.
 */
export function closestStopId(at: { lat: number; lon: number } | null, stops: CommuteStop[], buses: Record<string, StopTimetable | null>): string | null {
  if (!at) return null;
  let bestId: string | null = null;
  let bestMetres = Infinity;
  for (const stop of stops) {
    const point = stopPoint(stop, buses);
    if (!point) continue;
    const metres = distanceM([at.lat, at.lon], point);
    if (metres < bestMetres) {
      bestMetres = metres;
      bestId = stop.id;
    }
  }
  return bestId;
}
