import { AppState } from 'react-native';

import { serviceKey } from '@/data/connectionsStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { cancelLiveUpdate, cancelLiveUpdatesExcept, postLiveUpdate, type LiveUpdateSpec } from '@/native/apps';
import { whereText } from '@/root/widgets/commute/describe';
import {
  isTracking,
  leaveWindowOpen,
  busRealtimeOn,
  loadBusStops,
  refreshBusLive,
  refreshTrains,
  refreshTravel,
  stopTarget,
  stopTitle,
  upcomingFor,
  useCommuteStore,
  DEFAULT_LEAVE,
  type CommuteData,
  type BusStop,
  type CommuteStop,
  type LeaveAlert,
} from '@/root/widgets/commute/store';
import { activeRide, rideHeadline, tickRide } from '@/root/widgets/commute/ride';
import { stationLabel } from '@/root/widgets/commute/trains';
import { flightProgress, isAirborne } from '@/root/widgets/flight/api';
import { isWaiting, type FlightData } from '@/root/widgets/flight/checkin';
import { fetchScoreboard, fetchTeamGames, LEAGUES, pickGames, type Game, type Team } from '@/root/widgets/sports/api';
import { formatClock } from '@/utils/formatTime';
import { ensureNotificationPermission } from '@/utils/timerAlarm';

/**
 * Leaf's own live notifications: a card with something running - a timer or
 * stopwatch, a flight in the air or checked in, a game being played - shows
 * as an ongoing notification (a Live Update on Android 16), so it's there
 * from any app. Cards with nothing going on post nothing. Clocks tick in the
 * system, so this only re-posts when a card changes (and once a minute).
 */

/** A flight fix older than this isn't shown as live (Leaf may not have looked in a while). */
const FLIGHT_STALE_MS = 30 * 60_000;
/** Game data older than this isn't trusted as "live". */
const SPORTS_STALE_MS = 15 * 60_000;
/** While a leave alert is open, trains are checked this often. */
const COMMUTE_POLL_MS = 30_000;
/** While a game is live, scores are fetched this often even with Root off screen. */
const SPORTS_POLL_MS = 60_000;

const pad = (n: number) => String(n).padStart(2, '0');

function formatClockMs(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function formatLeft(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(minutes / 60);
  return h > 0 ? `${h}h ${minutes % 60}m` : `${minutes}m`;
}

function timerSpec(card: RootCard, now: number): LiveUpdateSpec | null {
  const data = card.data as { endsAt?: number | null; remainingMs?: number | null };
  if (typeof data.endsAt === 'number' && data.endsAt > now) {
    return {
      kind: 'timer',
      title: 'Timer',
      text: `Rings at ${formatClock(data.endsAt)}`,
      chronoBase: data.endsAt,
      countDown: true,
      timeoutAt: data.endsAt,
    };
  }
  if (typeof data.remainingMs === 'number' && data.remainingMs > 0) {
    const left = formatClockMs(data.remainingMs);
    return { kind: 'timer', title: 'Timer · paused', text: `${left} left`, chip: left };
  }
  return null;
}

function stopwatchSpec(card: RootCard): LiveUpdateSpec | null {
  const data = card.data as { startedAt?: number | null; accumulatedMs?: number; laps?: number[] };
  const banked = data.accumulatedMs ?? 0;
  const lapCount = data.laps?.length ?? 0;
  const laps = lapCount > 0 ? `${lapCount} lap${lapCount === 1 ? '' : 's'}` : null;
  if (typeof data.startedAt === 'number') {
    return { kind: 'stopwatch', title: 'Stopwatch', text: laps ?? 'Running', chronoBase: data.startedAt - banked, countDown: false };
  }
  if (banked > 0) {
    const shown = formatClockMs(banked);
    return { kind: 'stopwatch', title: 'Stopwatch · paused', text: laps ? `${shown} · ${laps}` : shown, chip: shown };
  }
  return null;
}

function flightSpec(card: RootCard, now: number): LiveUpdateSpec | null {
  const data = card.data as FlightData;
  if (!data.query) return null;
  const route = data.route ?? null;
  const path = route ? `${route.origin.iata} → ${route.destination.iata}` : null;
  if (isWaiting(data)) {
    return { kind: 'flight', title: `${data.query} · checked in`, text: path ? `${path} · waiting for take-off` : 'Waiting for take-off' };
  }
  const aircraft = data.aircraft;
  if (!aircraft || !isAirborne(aircraft) || !data.checkedAt || now - data.checkedAt > FLIGHT_STALE_MS) return null;
  if (!route) return { kind: 'flight', title: data.query, text: 'In the air' };
  const progress = flightProgress(aircraft, route);
  const landsAt = progress.remainingMs != null ? data.checkedAt + progress.remainingMs : null;
  return {
    kind: 'flight',
    title: `${data.query} · ${path}`,
    text: landsAt ? `Lands ${formatClock(landsAt)} · ${route.destination.city}` : `To ${route.destination.city}`,
    subText: `${Math.round(progress.remainingKm).toLocaleString()} km to go`,
    progress: progress.fraction,
    chip: landsAt ? formatLeft(landsAt - now) : undefined,
    ...(landsAt && landsAt > now ? { chronoBase: landsAt, countDown: true } : {}),
  };
}

function liveGame(card: RootCard, now: number): Game | null {
  const data = card.data as { games?: Game[]; checkedAt?: number };
  if (!data.checkedAt || now - data.checkedAt > SPORTS_STALE_MS) return null;
  return pickGames(data.games ?? [], 1).find((g) => g.state === 'in') ?? null;
}

function sportsSpec(card: RootCard, now: number): LiveUpdateSpec | null {
  const game = liveGame(card, now);
  if (!game) return null;
  const data = card.data as { league?: string };
  const league = LEAGUES.find((l) => l.key === data.league) ?? LEAGUES[0];
  const score = `${game.away.score ?? '0'}–${game.home.score ?? '0'}`;
  return {
    kind: 'sports',
    title: `${game.away.short} ${score} ${game.home.short}`,
    text: `${game.detail} · ${league.name}`,
    chip: score,
  };
}

/** A Commute card's leave alert and the stop it's for, when the alert is on and its window is open. */
function openLeaveAlert(card: RootCard, now: number): { alert: LeaveAlert; stop: CommuteStop; orsKey: string | null } | null {
  const data = card.data as CommuteData;
  // Travel time is routed with an OpenRouteService key (Settings → Connections) when there is one, else estimated.
  const orsKey = serviceKey('openrouteservice') || null;
  if (!data.leave?.enabled) return null;
  const alert: LeaveAlert = { ...DEFAULT_LEAVE, ...data.leave };
  if (!alert.from || !leaveWindowOpen(alert, now)) return null;
  const stop = data.stops?.find((s) => s.id === alert.stopId) ?? data.stops?.[0];
  return stop ? { alert, stop, orsKey } : null;
}

/** The stop a Commute card is tracking (its live button), if it still is. */
function trackedStop(card: RootCard, now: number): CommuteStop | null {
  const data = card.data as CommuteData;
  const stop = data.stops?.find((s) => s.id === data.track?.stopId);
  return stop && isTracking(data, stop.id, now) ? stop : null;
}

/**
 * Tracking a bus stop: the next bus and when it's due, from the timetable (buses aren't tracked, so
 * it's approximate), with a system-ticked countdown. Moves on to the next bus once it's gone.
 */
function busTrackSpec(stop: BusStop, now: number): LiveUpdateSpec {
  const here = stopTitle(stop);
  const next = upcomingFor(stop, useCommuteStore.getState(), now, 4).find((u) => u.time >= now - 15_000);
  if (!next) return { kind: 'commute', title: `${here} · next bus`, text: 'Checking the timetable…' };
  const minutes = Math.max(0, Math.ceil((next.time - now) / 60_000));
  const route = next.route ? `Bus ${next.route}` : 'Bus';
  return {
    kind: 'commute',
    title: minutes === 0 ? `${route} to ${next.destination} · at ${here} now` : `${route} to ${next.destination} · ${here} in ${next.live ? '' : '~'}${minutes} min`,
    text: `Leaves ${next.live ? '' : '~'}${formatClock(next.time)} (${next.live ? 'tracked' : 'timetable'})`,
    chip: `${next.live ? '' : '~'}${minutes}m`,
    ...(next.time > now ? { chronoBase: next.time, countDown: true } : {}),
  };
}

/**
 * Tracking a train stop: the next train your way - when it reaches your
 * station (a system-ticked countdown), where it is now, its platform and
 * status. Moves on to the next train once it's gone.
 */
function trackSpec(card: RootCard, now: number): LiveUpdateSpec | null {
  const stop = trackedStop(card, now);
  if (!stop) return null;
  if (stop.kind === 'bus') return busTrackSpec(stop, now);
  const here = stationLabel(stop.station);
  const next = upcomingFor(stop, useCommuteStore.getState(), now, 4).find((u) => !u.train?.cancelled && u.time >= now - 15_000);
  if (!next) return { kind: 'commute', title: `${here} · next train`, text: 'Checking Transperth…' };
  const minutes = Math.max(0, Math.ceil((next.time - now) / 60_000));
  const train = next.train;
  return {
    kind: 'commute',
    title: minutes === 0 ? `Train to ${next.destination} · at ${here} now` : `Train to ${next.destination} · ${here} in ${minutes} min`,
    text: whereText(stop, next, now) ?? `Leaves ${here} at ${formatClock(next.time)}`,
    subText: train ? [train.platform ? `Plat ${train.platform}` : null, train.status || null].filter(Boolean).join(' · ') || undefined : undefined,
    chip: `${minutes}m`,
    ...(next.time > now ? { chronoBase: next.time, countDown: true } : {}),
  };
}

/**
 * Stop alert: the ride you said you're on - when to get off, counted down by the system, from the timetable (moved by the one live
 * check near the end). Shows ahead of everything else the card could say.
 */
function rideSpec(card: RootCard, now: number): LiveUpdateSpec | null {
  const ride = activeRide(card.data as CommuteData, now);
  if (!ride) return null;
  const to = stationLabel(ride.to);
  const minutes = Math.max(0, Math.ceil((ride.arriveAt - now) / 60_000));
  const late = ride.check?.state === 'done' ? Math.round((ride.check.delaySec ?? 0) / 60) : null;
  return {
    kind: 'commute',
    title: rideHeadline(ride, now),
    text: `Arrives ${ride.check?.state === 'done' ? '' : '~'}${formatClock(ride.arriveAt)} · ${ride.check?.state === 'done' ? 'checked live' : ride.basis === 'timetable' ? 'by the timetable' : 'roughly'}`,
    subText: `${stationLabel(ride.from)} → ${to}${ride.next?.length ? ` → ${ride.next.join(' → ')}` : ''}${late ? ` · ${late > 0 ? `${late} min late` : `${-late} min early`}` : ''}`,
    chip: `${minutes}m`,
    ...(ride.arriveAt > now ? { chronoBase: ride.arriveAt, countDown: true } : {}),
    timeoutAt: ride.arriveAt + 3 * 60_000,
  };
}

/**
 * Leave alert: counts down to when to set off for the next departure you can
 * still make - its live time for trains (delays included), the timetable's
 * for buses (~) - less the travel time and your spare minutes.
 */
function commuteSpec(card: RootCard, now: number): LiveUpdateSpec | null {
  const open = openLeaveAlert(card, now);
  if (!open) return null;
  const { alert, stop } = open;
  const state = useCommuteStore.getState();
  const travel = state.travel[card.id]?.seconds;
  if (travel == null) return null;
  const lead = (travel + alert.bufferMin * 60) * 1000;
  const next = upcomingFor(stop, state, now, 12).find((u) => !u.train?.cancelled && u.time - lead >= now - 30_000);
  if (!next) return null;
  const leaveBy = next.time - lead;
  const when = `${next.kind === 'bus' ? '~' : ''}${formatClock(next.time)}`;
  const what = next.route ? `${when} ${next.route} to ${next.destination}` : `${when} to ${next.destination}`;
  const train = next.train;
  return {
    kind: 'commute',
    title: leaveBy > now + 30_000 ? `Leave by ${formatClock(leaveBy)}` : 'Leave now',
    text: `${what} · ${stopTitle(stop)}`,
    subText: train ? [train.platform ? `Plat ${train.platform}` : null, train.status || null].filter(Boolean).join(' · ') || undefined : undefined,
    chip: formatLeft(Math.max(0, leaveBy - now)),
    ...(leaveBy > now ? { chronoBase: leaveBy, countDown: true } : {}),
    timeoutAt: next.time,
  };
}

/** Cards that can post a live notification (each can be turned off in its settings). */
export const LIVE_CARD_TYPES: ReadonlySet<string> = new Set(['timer', 'stopwatch', 'flight', 'sports', 'commute']);

function specFor(card: RootCard, now: number): LiveUpdateSpec | null {
  // Turned off for this card (its settings → Live notification).
  if ((card.data as { liveNotify?: boolean }).liveNotify === false) return null;
  switch (card.type) {
    case 'timer':
      return timerSpec(card, now);
    case 'stopwatch':
      return stopwatchSpec(card);
    case 'flight':
      return flightSpec(card, now);
    case 'sports':
      return sportsSpec(card, now);
    case 'commute':
      return rideSpec(card, now) ?? trackSpec(card, now) ?? commuteSpec(card, now);
    default:
      return null;
  }
}

let started = false;

export function startOwnLiveUpdates(): () => void {
  if (started) return () => {};
  started = true;
  /** Card id → what's posted (as JSON), to skip identical re-posts. */
  const posted = new Map<string, string>();
  let asked = false;
  let cleaned = false;

  const sync = () => {
    const now = Date.now();
    const wanted = new Map<string, LiveUpdateSpec>();
    if (useUiStore.getState().ownLiveUpdates) {
      for (const card of useRootStore.getState().cards) {
        if (card.deactivated) continue;
        const spec = specFor(card, now);
        if (spec) wanted.set(card.id, spec);
      }
    }
    // First pass: clear any left over from before Leaf restarted.
    if (!cleaned) {
      cleaned = true;
      cancelLiveUpdatesExcept([...wanted.keys()]);
    }
    for (const id of [...posted.keys()]) {
      if (!wanted.has(id)) {
        cancelLiveUpdate(id);
        posted.delete(id);
      }
    }
    if (wanted.size === 0) return;
    // Android 13+ needs permission to show them: asked once, the first time there's one to show.
    if (!asked) {
      asked = true;
      void ensureNotificationPermission();
    }
    for (const [id, spec] of wanted) {
      const json = JSON.stringify(spec);
      if (posted.get(id) === json) continue;
      postLiveUpdate(id, spec);
      posted.set(id, json);
    }
  };

  // Live games keep scoring while you're in another app: look now and then.
  const pollSports = async () => {
    const now = Date.now();
    if (!useUiStore.getState().ownLiveUpdates) return;
    for (const card of useRootStore.getState().cards) {
      if (card.deactivated || card.type !== 'sports' || !liveGame(card, now)) continue;
      const data = card.data as { league?: string; team?: Team | null; checkedAt?: number };
      if (data.checkedAt && now - data.checkedAt < SPORTS_POLL_MS - 5000) continue;
      const league = LEAGUES.find((l) => l.key === data.league) ?? LEAGUES[0];
      try {
        const games = data.team?.id ? await fetchTeamGames(league, data.team.id) : await fetchScoreboard(league);
        useRootStore.getState().updateCardData(card.id, { games, checkedAt: Date.now() });
      } catch {
        // Try again next round.
      }
    }
  };

  // A leave alert's window is open: keep its trains and travel time fresh, from any app.
  const pollCommute = async () => {
    const now = Date.now();
    if (!useUiStore.getState().ownLiveUpdates) return;
    for (const card of useRootStore.getState().cards) {
      if (card.deactivated || card.type !== 'commute' || (card.data as { liveNotify?: boolean }).liveNotify === false) continue;
      // A ride (the stop alert) makes its one live check when it's time, and nothing else: its times come from the timetable.
      if ((card.data as CommuteData).ride) {
        await tickRide(card.id, now);
        continue;
      }
      // Tracking a stop: keep its times fresh.
      const tracked = trackedStop(card, now);
      if (tracked) {
        if (tracked.kind === 'bus' && busRealtimeOn(card.data as CommuteData)) await refreshBusLive(tracked);
        await (tracked.kind === 'train' ? refreshTrains(tracked) : loadBusStops([tracked.stopId]));
        continue;
      }
      const open = openLeaveAlert(card, now);
      if (!open) continue;
      const { alert, stop, orsKey } = open;
      await Promise.all([
        stop.kind === 'train' ? refreshTrains(stop) : loadBusStops([stop.stopId]),
        refreshTravel(card.id, orsKey, alert, stopTarget(stop)),
      ]);
    }
    sync();
  };

  const unsubCards = useRootStore.subscribe((state, prev) => {
    if (state.cards !== prev.cards) sync();
  });
  const unsubUi = useUiStore.subscribe((state, prev) => {
    if (state.ownLiveUpdates !== prev.ownLiveUpdates) sync();
  });
  // New train times: a tracking notification follows straight away.
  const unsubCommute = useCommuteStore.subscribe((state, prev) => {
    if (state.trains !== prev.trains) sync();
  });
  const appState = AppState.addEventListener('change', sync);
  const minute = setInterval(sync, 60_000);
  const sports = setInterval(() => void pollSports(), SPORTS_POLL_MS);
  const commute = setInterval(() => void pollCommute(), COMMUTE_POLL_MS);
  void pollCommute();
  sync();

  return () => {
    started = false;
    unsubCards();
    unsubUi();
    unsubCommute();
    appState.remove();
    clearInterval(minute);
    clearInterval(sports);
    clearInterval(commute);
  };
}
