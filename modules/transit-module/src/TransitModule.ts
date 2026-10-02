import { NativeModule, requireNativeModule } from 'expo';

import type { TimetableStatus, TransitStop } from './TransitModule.types';

declare class TransitModule extends NativeModule<{}> {
  getStatus(): Promise<TimetableStatus>;
  /**
   * Downloads the timetable when it's changed (or `force`), then extracts
   * departures for `stopIds` (dropping extracts for stops no longer listed).
   */
  sync(stopIds: string[], force: boolean): Promise<TimetableStatus>;
  /** Deletes the downloaded timetable and every extract. */
  clear(): Promise<TimetableStatus>;
  /** The timetable's train platforms (GTFS stop ids) for stations named like "Claremont Stn". */
  findRailStops(names: string[]): Promise<string[]>;
  searchStops(query: string, limit: number): Promise<TransitStop[]>;
  /** A stop's extract as JSON (see StopTimetable), or null when there's none. */
  getStopTimetable(stopId: string): Promise<string | null>;
  /** A bus route's whole timetable as JSON (see RouteTimetable), by its number on the sign; null when there's no timetable or no such route. */
  getRouteTimetable(code: string): Promise<string | null>;
}

export default requireNativeModule<TransitModule>('TransitModule');
