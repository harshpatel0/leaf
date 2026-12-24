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
  /** Where you get off, set in TransTrack ("Elizabeth Quay"): what "I'm on" needs. Null: not set. */
  getOff: string | null;
  /** The whistle: TransTrack's live notification is following this stop. */
  following: boolean;
  /** When live times were last asked for, whether or not any came; null when never. Changes once a `refresh` is finished. */
  triedAt: number | null;
  /** Transperth's service alerts for its line or routes. */
  alerts: ServiceAlert[];
  weather: StopWeather | null;
}

/** The weather where a stop is. */
export interface StopWeather {
  at: number;
  /** Degrees C. */
  temp: number;
  /** WMO weather code. */
  code: number;
  /** km/h */
  wind: number;
  day: boolean;
  /** What Transperth's heat limit for the line means for its trains now; null when there's no limit to go by (and for buses). */
  effect: 'none' | 'slower' | 'much_slower' | null;
}

export interface Journey {
  id: string;
  name: string;
  stops: JourneyStop[];
  /** Transperth's service alerts for its stops that TransTrack already holds. */
  alerts: ServiceAlert[];
}

export interface ServiceAlert {
  title: string;
  url: string | null;
}

/** The round line marker: a train line's letter, or a bus number, on its colour. */
export interface Bullet {
  text: string;
  /** "#RRGGBB", as TransTrack draws it. */
  color: string;
  ink: string;
}

/** A place on a ride. */
export interface RideStop {
  name: string;
  /** When the ride gets there, any known delay (live, geofence or GPS) worked in. */
  at: number;
  /** Minutes it's timetabled to wait there; null for none. */
  waitMin: number | null;
}

/**
 * A ride ("I'm on"). Everything TransTrack's own ride card says, so Leaf can draw the same card and move it along by the
 * clock: waiting until `boarded` or `boardAt`, then on board, then arrived from `arriveAt`.
 */
export interface Ride {
  id: string;
  journeyId: string | null;
  kind: Vehicle;
  bullet: Bullet;
  /** The stripe and route strip's colour. */
  color: string;
  /** "Yanchep Line to Elizabeth Quay", "Bus 950 to Morley" */
  vehicle: string;
  /** Where you got on, and where you get off; the stand apart ("Stand 3"), null for none. */
  from: string;
  fromStand: string | null;
  place: string;
  placeStand: string | null;
  boardAt: number;
  arriveAt: number;
  boarded: boolean;
  /** "4 min late", "on time", "usually ~3 min late" */
  note: string | null;
  /** What to catch next: "920 at 11:16, Stand 3, you’ll have 6 min" */
  transfer: string | null;
  /** Every stop after `from`, up to and including where you get off. */
  stops: RideStop[];
}

/** A leave alert's next time to go. Set up, changed and switched off in TransTrack. */
export interface LeaveAlert {
  /** The plan's id. */
  id: string;
  journeyId: string;
  /** What its notification says now, or will first say: "Leave at 7:14 am", "Time to leave". */
  title: string;
  text: string;
  /** When to start walking, and the latest that still catches it. */
  leaveAt: number;
  leaveBy: number | null;
  /** The departure it's for. */
  departAt: number | null;
  /** Its heads-up: from here until `until` it's worth showing. */
  from: number;
  until: number;
  color: string;
}

/** `/journeys` */
export interface JourneysAnswer extends FeedHead {
  lines: FeedLines;
  journeys: Journey[];
  rides: Ride[];
  /** The next one of each plan that's on, soonest first; not those done for today. */
  leave: LeaveAlert[];
  /** When the service alerts were last fetched; null when never, so none listed doesn't mean none. */
  alertsAt: number | null;
  /** The actions this TransTrack takes; Leaf only offers these. */
  actions: FeedAction[];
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
  line: { id: string; name: string; color: string; glyph: string; stations: { id: string; name: string }[]; alerts: ServiceAlert[]; link: string } | null;
}

/**
 * What Leaf can ask TransTrack to do, through the provider's `call(authority, method, arg, null)`. The answer is a Bundle with
 * one string, `json`: an ActionAnswer. The result itself shows up in `/journeys`, which then says it changed.
 */
export type FeedAction =
  /** "I'm on" at a saved stop (arg: stop id): starts its ride, already on board, as `boardNow` does. */
  | 'board'
  /** "I'm on" for a ride still waiting to leave (arg: ride id). */
  | 'boarded'
  /** "End ride" / "Done" (arg: ride id). */
  | 'end'
  /** Start or stop following a stop with the whistle (arg: stop id). */
  | 'follow'
  /** Ask for a saved stop's live times now, wherever you are (arg: stop id). */
  | 'refresh'
  /** A leave alert is done for today (arg: plan id). */
  | 'leaveDone';

export interface ActionAnswer {
  version: number;
  /**
   * - `done`: it has happened.
   * - `started`: being worked on; `/journeys` changes when it's finished.
   * - `refused`: it can't be done; `message` says why, in words for the user.
   * - `open`: only TransTrack itself can do it (a permission to ask for): Leaf opens `link`.
   */
  status: 'done' | 'started' | 'refused' | 'open';
  message: string | null;
  link: string | null;
}
