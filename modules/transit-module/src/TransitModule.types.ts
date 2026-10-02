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
  /** Disk the downloaded timetable and extracts take. */
  bytes: number;
}

/** One service calendar (GTFS calendar.txt + calendar_dates.txt) - which days a trip runs. */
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
  /** Where the stop is (0 when unknown). */
  lat?: number;
  lon?: number;
  /**
   * How buses reach this stop, one path per route and headsign: the stops before it, each
   * [lat, lon, seconds before the bus reaches this stop, stop name], furthest first, ending at the stop (0).
   */
  approach?: { route: string; headsign: string; /** Seconds the bus waits at this stop before leaving (a layover); 0 for most. */ dwell?: number; points: [number, number, number, string][];
    /** The stops after this one, each [lat, lon, seconds after the bus leaves this stop, stop name] - for buses that have just left. */
    away?: [number, number, number, string][];
  }[];
  routes: string[];
  departures: [number, string, string, number][];
  services: TransitService[];
}

/**
 * One bus route's whole timetable (see TransitModule.getRouteTimetable): the stops it serves and every trip's times along them.
 * `stops`: [GTFS stop id, the number on the sign, name, lat, lon]. A trip's `t` is its stops in order, each
 * [index into `stops`, arrival, departure] in seconds after the service day's midnight (may pass 24h).
 */
export interface RouteTimetable {
  v: number;
  code: string;
  /** The route's long names ("Perth - Warwick"). */
  names: string[];
  stops: [string, string, string, number, number][];
  services: TransitService[];
  /** s: index into `services`; h: headsign; d: direction (0 or 1). Earliest first. */
  trips: { s: number; h: string; d: number; t: [number, number, number][] }[];
}
