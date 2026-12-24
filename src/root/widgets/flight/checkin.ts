import { useRootStore, type RootCard } from '@/data/rootStore';
import { fetchAircraft, fetchRoute, flightProgress, isAirborne, parseQuery, type Aircraft, type Route } from '@/root/widgets/flight/api';
import { haptics } from '@/utils/haptics';
import { notifyNow } from '@/utils/timerAlarm';

export interface FlightData {
  /** What the user typed: QF72, QFA72, VH-EBK, 7c146e… */
  query?: string;
  /** Track now, or check in and wait for it to take off. */
  mode?: 'track' | 'checkin';
  /** Check-in: when it was seen taking off. Unset while still waiting. */
  departedAt?: number | null;
  /** Check-in: the route was looked up from the flight number before take-off. */
  routeTried?: boolean;
  aircraft?: Aircraft | null;
  route?: Route | null;
  /** Last successful check (found or not). */
  checkedAt?: number;
  /** The faint terrain map behind the expanded card. On unless turned off. */
  showMap?: boolean;
  /** Tracking: seconds between position updates while the card is open on screen. */
  trackEverySec?: number;
  /** Check-in: minutes between looks while waiting for take-off. */
  checkinEveryMin?: number;
}

export const TRACK_EVERY_OPTIONS = [10, 15, 30, 60] as const;
export const DEFAULT_TRACK_EVERY_SEC = 15;
export const CHECKIN_EVERY_OPTIONS = [1, 2, 5, 10] as const;
export const DEFAULT_CHECKIN_EVERY_MIN = 2;

/** How often the watcher wakes to see whether any waiting flight is due a look. */
const WATCH_TICK_MS = 15_000;

export function isWaiting(data: FlightData): boolean {
  return data.mode === 'checkin' && !data.departedAt;
}

function formatLeft(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/**
 * Checked in and just seen airborne: switch the card to tracking, give a
 * firm tap, and post "QF72 has taken off".
 */
export function markDeparted(card: RootCard, aircraft: Aircraft, route: Route | null) {
  const data = card.data as FlightData;
  useRootStore.getState().updateCardData(card.id, { departedAt: Date.now(), aircraft, route, checkedAt: Date.now() });
  haptics.success();
  const progress = route ? flightProgress(aircraft, route) : null;
  const where = route ? ` to ${route.destination.city || route.destination.iata}` : '';
  const left = progress?.remainingMs != null ? ` - ${formatLeft(progress.remainingMs)} to go` : '';
  void notifyNow(`${data.query ?? 'Your flight'} has taken off`, `On its way${where}${left}.`);
}

/** One look for a waiting flight: its route (once), whether it's at the gate, and whether it's up. */
async function checkCard(card: RootCard) {
  const data = card.data as FlightData;
  const query = data.query ? parseQuery(data.query) : null;
  if (!query) return;
  const update = (patch: Record<string, unknown>) => useRootStore.getState().updateCardData(card.id, patch);
  // The card can be given another flight, switched to tracking, turned off or removed while a look is out: drop that answer.
  const current = () => {
    const now = useRootStore.getState().cards.find((c) => c.id === card.id);
    return !!now && !now.deactivated && isWaiting(now.data as FlightData) && (now.data as FlightData).query === data.query;
  };

  let route = data.route ?? null;
  if (!data.routeTried && query.kind === 'callsign') {
    route = await fetchRoute(query.value).catch(() => null);
    if (!current()) return;
    if (route) update({ route, routeTried: true });
  }

  const aircraft = await fetchAircraft(query);
  if (aircraft?.callsign && !route) route = await fetchRoute(aircraft.callsign).catch(() => null);
  if (!current()) return;
  if (isAirborne(aircraft)) {
    markDeparted(card, aircraft as Aircraft, route);
    return;
  }
  // Still on the ground (or its transponder is off): note what was seen.
  // The route counts as tried only now something has answered (offline, it's looked up again next time).
  update({ aircraft, route, routeTried: true, checkedAt: Date.now() });
}

let started = false;

/**
 * Watches every checked-in flight card until it takes off - while Canopy is
 * running, whether or not Root is on screen.
 */
export function startFlightCheckinSync(): () => void {
  if (started) return () => {};
  started = true;
  let busy = false;
  /** Last attempt per card, success or not - a failed look still waits its turn. */
  const lastTried = new Map<string, number>();

  const tick = async () => {
    // Keeps looking while you're in other apps too - a launcher stays running,
    // and one small request every couple of minutes is cheap.
    if (busy) return;
    const now = Date.now();
    const due = useRootStore.getState().cards.filter((c) => {
      const data = c.data as FlightData;
      if (c.deactivated || c.type !== 'flight' || !isWaiting(data)) return false;
      const every = (data.checkinEveryMin ?? DEFAULT_CHECKIN_EVERY_MIN) * 60_000;
      const last = Math.max(lastTried.get(c.id) ?? 0, data.checkedAt ?? 0);
      return now - last >= every;
    });
    if (due.length === 0) return;
    busy = true;
    try {
      for (const card of due) {
        lastTried.set(card.id, Date.now());
        await checkCard(card).catch(() => {});
      }
    } finally {
      busy = false;
    }
  };

  void tick();
  const id = setInterval(tick, WATCH_TICK_MS);
  return () => {
    started = false;
    clearInterval(id);
  };
}
