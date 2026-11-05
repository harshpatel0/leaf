import { useEffect, useRef } from 'react';
import { SETTLE_DELAY } from '@/root/settleDelay';
import { useNow } from '@/hooks/useNow';
import { type StopTimetable } from '@/native/transit';
import { isNearStop, useKeepFixFresh } from '@/root/widgets/commute/proximity';
import { ensureTimetable, pollIntervalMs, refreshAlerts, refreshBusLive, refreshTrains, trainKey, upcomingFor, useCommuteStore, type BusStop, type CommuteData, type CommuteStop, type TrainStop } from '@/root/widgets/commute/store';

/** How often the card's text (countdowns, statuses) is worked out again while in view; the maps tick each second on their own. */
export const TEXT_TICK_MS = 5_000;

export const COLLAPSED_STOPS = 2;

export const COLLAPSED_ROWS = 2;

export const EXPANDED_ROWS = 4;

export const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Transperth's terms for its data: say where it's available from. Shown in the card's settings. */
export const SPATIAL_DATA_CREDIT = 'Transperth Spatial Data is available free of charge from www.transperth.wa.gov.au';

/** Live data older than this is shown as approximate: the board may have moved on (a failed or rate-limited refresh looks like this). */
export const STALE_MS = 90_000;

/** The poll loop's beat; each stop is asked about no more often than `pollIntervalMs` says. */
const BEAT_MS = 10_000;

/**
 * Ticks the stops nearest to being due first (the request budget goes to them), each at its own pace.
 * The faster pace near a departure is only for a card being looked at (`watching`); otherwise - the
 * pinned strip, say - it keeps the slow base rate, since nobody's there to see the extra updates.
 */
function pollStops<T extends CommuteStop>(stops: T[], watching: boolean, refresh: (stop: T, maxAgeMs: number) => void) {
  const state = useCommuteStore.getState();
  const now = Date.now();
  stops
    .map((stop) => ({ stop, next: upcomingFor(stop, state, now, 1)[0]?.time ?? Infinity }))
    .sort((a, b) => a.next - b.next)
    .forEach(({ stop, next }) => refresh(stop, pollIntervalMs(Number.isFinite(next) ? next - now : null, stop.kind, watching) - 1500));
}

/** "5 min ago", "3h ago", "2d ago". */
export const agoLong = (ms: number) => (ms < 3600_000 ? ago(ms) : ms < 86_400_000 ? `${Math.round(ms / 3600_000)}h ago` : `${Math.round(ms / 86_400_000)}d ago`);

/** "12s ago", "3 min ago". */
export const ago = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))}s ago` : `${Math.round(ms / 60_000)} min ago`);

/** The stop the map watches: the chosen one, else the first that has a map. */
export function watchedStop(data: CommuteData, pool: CommuteStop[] = data.stops ?? []): CommuteStop | null {
  return pool.find((s) => s.id === data.watch) ?? pool[0] ?? null;
}

/** The stops that have a map: every train stop, and each bus stop once its timetable has the paths buses come in by. */
export const mapStopsOf = (stops: CommuteStop[], buses: Record<string, StopTimetable | null>) =>
  stops.filter((s) => s.kind === 'train' || !!buses[s.stopId]?.approach?.length);

/** Keeps a set of stops fresh while `active`: live trains every 30s, bus timetable extracts in place. */
export function useCommuteRefresh(stops: CommuteStop[], active: boolean, realtime = false, watching = true) {
  // Which stops are worth asking about depends on where you are: keep the position about a minute fresh.
  useKeepFixFresh(active, useNow());
  const trainStops = stops.filter((s): s is TrainStop => s.kind === 'train');
  const busIds = stops.filter((s): s is BusStop => s.kind === 'bus').map((s) => s.stopId);
  const trainsKey = trainStops.map(trainKey).join(',');
  const busKey = busIds.join(',');
  const busStops = stops.filter((s): s is BusStop => s.kind === 'bus');
  const busRef = useRef(busStops);
  useEffect(() => {
    busRef.current = busStops;
  });
  const trainsRef = useRef(trainStops);
  useEffect(() => {
    trainsRef.current = trainStops;
  });

  useEffect(() => {
    if (!active || !trainsKey) return;
    // The closer the next train, the faster its board is asked about (30 s → 20 s → 10 s), within a shared request budget.
    const tick = () => pollStops(trainsRef.current, watching, (stop, maxAge) => void refreshTrains(stop, maxAge));
    // A beat after landing, so the cards' first fetches don't all fire in the settle frame.
    const first = setTimeout(tick, SETTLE_DELAY.commute);
    const id = setInterval(tick, BEAT_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [active, trainsKey, watching]);

  useEffect(() => {
    if (!active) return;
    // Train stations too: the timetable is what the trains fall back to when Transperth's live board can't be had.
    if (busKey || trainsKey) void ensureTimetable();
  }, [active, busKey, trainsKey]);

  // Realtime buses (opt-in, experimental): the stops on screen, every ~20 s, backing off by itself on errors.
  useEffect(() => {
    if (!active || !realtime || !busKey) return;
    const tick = () => pollStops(busRef.current, watching, (stop, maxAge) => void refreshBusLive(stop, maxAge));
    const first = setTimeout(tick, SETTLE_DELAY.commute);
    const id = setInterval(tick, BEAT_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [active, realtime, busKey, watching]);

  // Service alerts: checked when the card is on screen, and every few minutes after (it only asks Transperth every 15).
  // Only while you're within walking distance of one of the card's stops: no point asking about a line you can't get to.
  const anyStops = stops.length > 0;
  const stopsRef = useRef(stops);
  useEffect(() => {
    stopsRef.current = stops;
  });
  useEffect(() => {
    if (!active || !anyStops) return;
    const check = () => {
      const buses = useCommuteStore.getState().buses;
      if (stopsRef.current.some((s) => isNearStop(s, buses))) void refreshAlerts();
    };
    const first = setTimeout(check, SETTLE_DELAY.commute);
    const id = setInterval(check, 5 * 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [active, anyStops]);

}
