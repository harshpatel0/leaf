import { AppState } from 'react-native';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { cancelLiveUpdate, cancelLiveUpdatesExcept, postLiveUpdate, type LiveUpdateSpec } from '@/native/apps';
import { flightProgress, isAirborne } from '@/root/widgets/flight/api';
import { isWaiting, type FlightData } from '@/root/widgets/flight/checkin';
import { fetchScoreboard, fetchTeamGames, LEAGUES, pickGames, scoreLine, type Game, type Team } from '@/root/widgets/sports/api';
import { formatClock, pad } from '@/utils/formatTime';
import { ensureNotificationPermission } from '@/utils/timerAlarm';
import { GAP } from '@/utils/gap';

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
/** While a game is live, scores are fetched this often even with Root off screen. */
const SPORTS_POLL_MS = 60_000;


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
    return { kind: 'timer', title: 'Timer paused', text: `${left} left`, chip: left };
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
    return { kind: 'stopwatch', title: 'Stopwatch paused', text: laps ? `${shown}${GAP}${laps}` : shown, chip: shown };
  }
  return null;
}

function flightSpec(card: RootCard, now: number): LiveUpdateSpec | null {
  const data = card.data as FlightData;
  if (!data.query) return null;
  const route = data.route ?? null;
  const path = route ? `${route.origin.iata} → ${route.destination.iata}` : null;
  if (isWaiting(data)) {
    return { kind: 'flight', title: `${data.query} checked in`, text: path ? `${path}, waiting for take-off` : 'Waiting for take-off' };
  }
  const aircraft = data.aircraft;
  if (!aircraft || !isAirborne(aircraft) || !data.checkedAt || now - data.checkedAt > FLIGHT_STALE_MS) return null;
  if (!route) return { kind: 'flight', title: data.query, text: 'In the air' };
  const progress = flightProgress(aircraft, route);
  const landsAt = progress.remainingMs != null ? data.checkedAt + progress.remainingMs : null;
  return {
    kind: 'flight',
    title: `${data.query}${GAP}${path}`,
    text: landsAt ? `Lands ${formatClock(landsAt)} in ${route.destination.city}` : `To ${route.destination.city}`,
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
  const score = game.cricket ? (game.away.score ?? game.home.score ?? 'Live') : `${game.away.score ?? '0'}–${game.home.score ?? '0'}`;
  return {
    kind: 'sports',
    title: scoreLine(game),
    text: `${game.detail}${GAP}${league.name}`,
    chip: score,
  };
}

/** Cards that can post a live notification (each can be turned off in its settings). */
export const LIVE_CARD_TYPES: ReadonlySet<string> = new Set(['timer', 'stopwatch', 'flight', 'sports']);

export function specFor(card: RootCard, now: number): LiveUpdateSpec | null {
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
      const { cards, disabledWidgets } = useRootStore.getState();
      for (const card of cards) {
        if (card.deactivated || disabledWidgets.includes(card.type)) continue;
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
      void ensureNotificationPermission().then((granted) => {
        if (!granted) return;
        // What was posted while Android was still asking never showed: post it again.
        for (const id of [...posted.keys()]) posted.set(id, '');
        sync();
      });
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
    const { cards, disabledWidgets } = useRootStore.getState();
    if (disabledWidgets.includes('sports')) return;
    for (const card of cards) {
      if (card.deactivated || card.type !== 'sports' || !liveGame(card, now)) continue;
      const data = card.data as { league?: string; team?: Team | null; checkedAt?: number };
      if (data.checkedAt && now - data.checkedAt < SPORTS_POLL_MS - 5000) continue;
      const league = LEAGUES.find((l) => l.key === data.league) ?? LEAGUES[0];
      try {
        const games = data.team?.id ? await fetchTeamGames(league, data.team.id) : await fetchScoreboard(league);
        // Another league or team was picked meanwhile: these games aren't the card's any more.
        const current = useRootStore.getState().cards.find((c) => c.id === card.id)?.data as typeof data | undefined;
        if (!current || current.league !== data.league || current.team?.id !== data.team?.id) continue;
        useRootStore.getState().updateCardData(card.id, { games, checkedAt: Date.now() });
      } catch {
        // Try again next round.
      }
    }
  };

  const unsubCards = useRootStore.subscribe((state, prev) => {
    if (state.cards !== prev.cards || state.disabledWidgets !== prev.disabledWidgets) sync();
  });
  const unsubUi = useUiStore.subscribe((state, prev) => {
    if (state.ownLiveUpdates !== prev.ownLiveUpdates) sync();
  });
  const appState = AppState.addEventListener('change', sync);
  const minute = setInterval(sync, 60_000);
  const sports = setInterval(() => void pollSports(), SPORTS_POLL_MS);
  sync();

  return () => {
    started = false;
    unsubCards();
    unsubUi();
    appState.remove();
    clearInterval(minute);
    clearInterval(sports);
  };
}
