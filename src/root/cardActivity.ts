import { AppState } from 'react-native';

import { PageId } from '@/consts/pages';
import { usePinnedStore } from '@/data/pinnedStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { WIDGETS } from '@/root/registry';
import { lastEdge, type CommuteSchedule } from '@/root/widgets/commute/schedule';
import { isNavigating } from '@/root/widgets/gps/nav/navStore';

/**
 * Switching cards off without deleting them. A card that asks a web source (weather, commute, flights...)
 * can be turned off: it collapses to a title with a Turn on button, drops its pin (remembering it) and
 * nothing of it runs - no polling, no live notification. Expanding it (or Turn on) brings it back and
 * pins it again. Deleting a card uses the same step (`stopCard`), then removes the card as well.
 *
 * Settings can also switch idle cards off by themselves, and bring those back at a set time of day.
 */

const SWEEP_MS = 60_000;
/** Real use of a card (opened it, a tap on its pin) resets its idle clock - session only. */
const lastUsed = new Map<string, number>();
const viewing = new Set<string>();

export const canDeactivate = (card: RootCard): boolean => WIDGETS[card.type]?.polls === true;

const pinTarget = (cardId: string) => ({ kind: 'card', cardId }) as const;

/** The step deleting and switching off share: the card leaves the pinned strip. Returns whether it was pinned. */
export function stopCard(card: RootCard): boolean {
  const pins = usePinnedStore.getState();
  const pinned = pins.items.some((item) => item.kind === 'card' && item.cardId === card.id);
  if (pinned) pins.unpinTarget(pinTarget(card.id));
  return pinned;
}

export function deactivateCard(card: RootCard, auto = false): void {
  if (card.deactivated || !canDeactivate(card)) return;
  const pinned = stopCard(card);
  useRootStore.setState((state) => ({
    cards: state.cards.map((c) => (c.id === card.id ? { ...c, collapsed: true, deactivated: { at: Date.now(), auto, pinned } } : c)),
  }));
}

/** Bring a card back. `expand` false keeps it collapsed (the schedule wakes cards quietly). */
export function activateCard(card: RootCard, expand = true): void {
  const was = card.deactivated;
  if (!was) return;
  lastUsed.set(card.id, Date.now());
  useRootStore.setState((state) => ({
    cards: state.cards.map((c) => (c.id === card.id ? { ...c, collapsed: expand ? false : c.collapsed, deactivated: undefined } : c)),
  }));
  if (was.pinned) usePinnedStore.getState().pin(pinTarget(card.id));
}

/** The user used this card: its idle clock starts over. */
export function touchCard(cardId: string): void {
  lastUsed.set(cardId, Date.now());
}

/** Held open (full screen) - never counts as idle. */
export function setViewing(cardId: string, on: boolean): void {
  if (on) viewing.add(cardId);
  else viewing.delete(cardId);
  lastUsed.set(cardId, Date.now());
}

/** The latest moment at or before `now` that the clock read `minutes` after midnight. */
function lastOccurrence(minutes: number, now: number): number {
  const at = new Date(now);
  at.setHours(0, 0, 0, 0);
  let t = at.getTime() + minutes * 60_000;
  if (t > now) t -= 86_400_000;
  return t;
}

/**
 * A TransTrack card with its weekly schedule on wakes and sleeps by it. Each wake or sleep moment is applied once (remembered on the
 * card), so turning the card on or off by hand sticks until the next one. Returns whether the schedule has the card (so the idle
 * sleep and the daily wake-up leave it alone).
 */
function applySchedule(card: RootCard, now: number): boolean {
  const schedule = (card.data as { schedule?: CommuteSchedule }).schedule;
  if (!schedule?.enabled) return false;
  const edge = lastEdge(schedule, now);
  if (!edge || (card.data as { scheduleEdge?: number }).scheduleEdge === edge.at) return true;
  if (edge.awake) {
    if (card.deactivated) activateCard(card, false);
  } else if (!card.deactivated && canDeactivate(card)) {
    deactivateCard(card, true);
  }
  useRootStore.getState().updateCardData(card.id, { scheduleEdge: edge.at });
  return true;
}

function sweep(): void {
  const { pauseIdleMinutes, wakeAtMinutes, settledPage, sleepTypes } = useUiStore.getState();
  const now = Date.now();
  const watching = AppState.currentState === 'active' && settledPage === PageId.Root;
  for (const card of useRootStore.getState().cards) {
    // TransTrack's own weekly schedule stands in for the idle sleep and the wake-up time below (see commute/schedule.ts).
    if (card.type === 'commute' && applySchedule(card, now)) continue;
    if (card.deactivated) {
      if (card.deactivated.auto && wakeAtMinutes >= 0 && card.deactivated.at < lastOccurrence(wakeAtMinutes, now)) {
        activateCard(card, false);
      }
      continue;
    }
    // Only the kinds of card chosen in Settings sleep by themselves (and a card can opt out on its own).
    // The GPS card never sleeps while it's guiding a drive.
    if (card.type === 'gps' && isNavigating()) continue;
    if (pauseIdleMinutes <= 0 || !canDeactivate(card) || !sleepTypes.includes(card.type) || (card.data as { autoPause?: boolean }).autoPause === false) continue;
    // Looking at it open on Root, or holding it full screen, is use.
    if (viewing.has(card.id) || (watching && !card.collapsed)) lastUsed.set(card.id, now);
    const last = lastUsed.get(card.id);
    if (last === undefined) lastUsed.set(card.id, now);
    else if (now - last >= pauseIdleMinutes * 60_000) deactivateCard(card, true);
  }
}

let started = false;

export function startCardActivity(): () => void {
  if (started) return () => {};
  started = true;
  // Expanding a switched-off card - by its arrow, Open all, a chip - turns it back on.
  const unsub = useRootStore.subscribe((state, prev) => {
    if (state.cards === prev.cards) return;
    for (const card of state.cards) if (card.deactivated && !card.collapsed) activateCard(card);
  });
  const app = AppState.addEventListener('change', (s) => {
    if (s === 'active') sweep();
  });
  const timer = setInterval(sweep, SWEEP_MS);
  sweep();
  return () => {
    unsub();
    app.remove();
    clearInterval(timer);
    started = false;
  };
}
