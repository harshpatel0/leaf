/**
 * What TransTrack (the transport app) tells Leaf: the JSON of its read-only feed,
 * `content://com.harshpatel.transtrack.feed/...`. TransTrack does the working out; Leaf only shows it.
 *
 * Times are epoch ms and Leaf counts down by itself. Unknown values are null. Within a version TransTrack only adds
 * fields, so anything not listed here is ignored. No imports: this file is the contract, shared with TransTrack.
 */
export const FEED_VERSION = 1;

/**
 * - `loading`: being worked out (an unfollowed stop's timetable takes a few seconds). Read again when the feed says it changed.
 * - `no_timetable`: TransTrack hasn't downloaded the timetable yet.
 * - `off`: "Share with Leaf" is switched off in TransTrack.
 */
export type FeedStatus = 'ok' | 'loading' | 'no_timetable' | 'no_journeys' | 'not_found' | 'off';

export interface FeedHead {
  version: number;
  appVersion: string;
  generatedAt: number;
  status: FeedStatus;
}

export type Vehicle = 'train' | 'bus';

export interface Departure {
  /** When it leaves, any known delay included. */
  at: number;
  /** The bus number, or the train's line name. */
  route: string;
  to: string;
  /** Tracked by Transperth, not from the timetable. */
  live: boolean;
  /** Minutes late (negative: early); null when not known. */
  delayMin: number | null;
  platform: string | null;
  cars: number | null;
  cancelled: boolean;
  /** On the timetable but missing from a healthy live board: may be cancelled. */
  notListed: boolean;
}

/** Departures, and where the times came from. */
export interface Board {
  source: 'live' | 'timetable';
  /** When live times were last read. */
  liveAt: number | null;
  /** Soonest first; empty when nothing is coming. */
  departures: Departure[];
}

export interface FeedLine {
  /** "#RRGGBB" */
  color: string;
  glyph: string;
}

/** By line name ("Yanchep Line"). */
export type FeedLines = Record<string, FeedLine>;

export interface JourneyStop extends Board {
  /** TransTrack's own id for the saved stop. */
  id: string;
  name: string;
  kind: Vehicle;
  /** The train line's name; null for a bus stop. */
  line: string | null;
  /** How far away you are; null with no location. */
  metres: number | null;
}

export interface Journey {
  id: string;
  name: string;
  stops: JourneyStop[];
}

export interface Ride {
  id: string;
  journeyId: string | null;
  /** "Yanchep Line train", "950 bus" */
  vehicle: string;
  /** Where you get off. */
  place: string;
  boardAt: number;
  arriveAt: number;
  boarded: boolean;
  /** "4 min late" */
  note: string | null;
}

/** `/journeys` */
export interface JourneysAnswer extends FeedHead {
  lines: FeedLines;
  journeys: Journey[];
  rides: Ride[];
}

/** One result; `id` goes straight into `/stop/<id>`, `/station/<id>`, `/route/<id>` or `/line/<id>`. */
export interface SearchHit {
  kind: 'stop' | 'station' | 'route' | 'line';
  id: string;
  name: string;
  /** "Stop 12345 · 950, 960" */
  detail: string | null;
  /** The TransTrack screen that shows it: "transtrack://..." */
  link: string;
}

/** `/search?q=`: best first. */
export interface SearchAnswer extends FeedHead {
  results: SearchHit[];
}

/** `/stop/<id>` */
export interface StopAnswer extends FeedHead {
  stop: (Board & { id: string; code: string | null; name: string; lat: number | null; lon: number | null; routes: string[]; link: string }) | null;
}

/** `/station/<id>`: one board for the whole station (each departure says its line and platform). */
export interface StationAnswer extends FeedHead {
  lines: FeedLines;
  station: (Board & { id: string; name: string; lat: number | null; lon: number | null; lineNames: string[]; link: string }) | null;
}

/** A bus on the route now: placed by the timetable, moved along by a delay when one is known. */
export interface RouteVehicle {
  to: string;
  /** The stop it's at or last left, and the next one; null before the start or after the end. */
  lastStop: string | null;
  nextStop: string | null;
  nextStopAt: number | null;
  /** Its place is from tracking, not the timetable. */
  live: boolean;
  delayMin: number | null;
}

/** `/route/<id>` */
export interface RouteAnswer extends FeedHead {
  route: {
    id: string;
    name: string;
    link: string;
    directions: {
      to: string;
      stops: { id: string; code: string | null; name: string }[];
      /** The next times it leaves its first stop. */
      nextTrips: number[];
    }[];
    vehicles: RouteVehicle[];
  } | null;
}

/** `/line/<id>` */
export interface LineAnswer extends FeedHead {
  line: { id: string; name: string; color: string; glyph: string; stations: { id: string; name: string }[]; alerts: { title: string; url: string | null }[]; link: string } | null;
}
