import TransitModule, { type StopTimetable, type TimetableStatus, type TransitService, type TransitStop } from 'transit-module';

export type { StopTimetable, TimetableStatus, TransitService, TransitStop };

/**
 * Sole app-level entry point for transit-module - Transperth's official
 * timetable, downloaded and indexed on the phone. Nothing outside
 * `src/native/**` should import `transit-module` directly.
 */
export function getTimetableStatus(): Promise<TimetableStatus> {
  return TransitModule.getStatus();
}

/** Download the timetable if it changed (or `force`), and extract departures for these stops. */
export function syncTimetable(stopIds: string[], force = false): Promise<TimetableStatus> {
  return TransitModule.sync(stopIds, force);
}

/** Delete the downloaded timetable and all stop extracts. */
export function clearTimetable(): Promise<TimetableStatus> {
  return TransitModule.clear();
}

/** The timetable's train platforms (GTFS stop ids) for a station like "Claremont Stn"; empty until the timetable is downloaded. */
export function findRailStops(names: string[]): Promise<string[]> {
  return TransitModule.findRailStops(names).catch(() => []);
}

export function searchStops(query: string, limit = 20): Promise<TransitStop[]> {
  return TransitModule.searchStops(query, limit).catch(() => []);
}

export async function getStopTimetable(stopId: string): Promise<StopTimetable | null> {
  const json = await TransitModule.getStopTimetable(stopId).catch(() => null);
  if (!json) return null;
  try {
    return JSON.parse(json) as StopTimetable;
  } catch {
    return null;
  }
}
