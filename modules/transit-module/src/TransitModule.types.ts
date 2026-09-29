/** A stop from the official timetable (GTFS stops.txt). */
export interface TransitStop {
  id: string;
  /** The number on the stop's sign (what Transperth's SMS / app use). */
  code: string;
  name: string;
  lat: number;
  lon: number;
}

/** Where the downloaded timetable stands. */
export interface TimetableStatus {
  /** A timetable has been downloaded and indexed (stop search works). */
  hasData: boolean;
  /** When it was last downloaded or checked, ms since epoch; 0 when never. */
  syncedAt: number;
  /** The feed's own Last-Modified, as sent; empty when unknown. */
  feedModified: string;
  /** Stop ids with a departures extract ready. */
  stops: string[];
}

/** One service calendar (GTFS calendar.txt + calendar_dates.txt) — which days a trip runs. */
export interface TransitService {
  /** Seven 0/1 flags, Monday first. */
  days: string;
  /** yyyymmdd, inclusive. */
  start: string;
  end: string;
  /** Extra dates it runs (yyyymmdd). */
  add: string[];
  /** Dates it doesn't (yyyymmdd). */
  remove: string[];
}

/**
 * A stop's scheduled departures, extracted from the timetable.
 * `departures`: [seconds after the service day's midnight (may pass 24h),
 * route short name, headsign, index into `services`].
 */
export interface StopTimetable {
  id: string;
  code: string;
  name: string;
  routes: string[];
  departures: [number, string, string, number][];
  services: TransitService[];
}
