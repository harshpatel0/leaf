import { Directory, Paths } from 'expo-file-system';

import { SERVICES, useConnectionsStore } from '@/data/connectionsStore';
import { LIVE_CARD_ID, usePinnedStore } from '@/data/pinnedStore';
import { useRootStore, type ArchiveSet } from '@/data/rootStore';
import { mmkvStorage } from '@/data/storage';
import { migrateReminders } from '@/root/migrateReminders';
import { WIDGETS } from '@/root/registry';

/**
 * When a widget is taken out of Leaf, what was saved for it must not linger: a saved card of a
 * type this build doesn't know would crash everything that looks its widget up (the feed, the
 * pinned strip, search). So at start - before anything is drawn - this clears the leftovers:
 *   - cards of a widget that no longer exists (and their pins)
 *   - "switched off" entries, and kept data of deleted cards, for widgets that no longer exist
 *   - pins that point at a card that's gone
 *   - saved keys for a service that no longer exists
 *   - the timetable and polling settings of the card that asked Transperth itself (TransTrack has its own)
 * It runs on every start, so a backup restored from an older Leaf is cleaned the same way.
 * Nothing else is touched: cards of widgets that still exist keep their data.
 */
export function pruneRemovedCards(): void {
  // First, as moving Reminders adds to To do's list of kept sets.
  normaliseArchives();
  // Reminders moved into To do: bring their data across before the card type counts as gone.
  migrateReminders();
  clearOldTransit();
  const known = (type: string) => type in WIDGETS;
  const pins = usePinnedStore.getState();
  const root = useRootStore.getState();

  const gone = root.cards.filter((card) => !known(card.type));
  for (const card of gone) pins.unpinTarget({ kind: 'card', cardId: card.id });
  const staleSwitches = root.disabledWidgets.filter((type) => !known(type));
  const staleArchives = Object.keys(root.archived ?? {}).filter((type) => !known(type));
  if (gone.length > 0 || staleSwitches.length > 0 || staleArchives.length > 0) {
    useRootStore.setState((state) => ({
      cards: state.cards.filter((card) => known(card.type)),
      disabledWidgets: state.disabledWidgets.filter(known),
      archived: Object.fromEntries(Object.entries(state.archived ?? {}).filter(([type]) => known(type))),
    }));
  }

  // A pin whose card is gone (removed some other way) would draw nothing but still take a slot.
  const alive = new Set(useRootStore.getState().cards.map((card) => card.id));
  for (const item of usePinnedStore.getState().items) {
    if (item.kind === 'card' && item.cardId !== LIVE_CARD_ID && !alive.has(item.cardId)) {
      usePinnedStore.getState().unpinTarget({ kind: 'card', cardId: item.cardId });
    }
  }

  const services = new Set<string>(SERVICES.map((service) => service.id));
  const keys = useConnectionsStore.getState().keys;
  const staleKeys = Object.keys(keys).filter((id) => !services.has(id));
  if (staleKeys.length > 0) {
    useConnectionsStore.setState({ keys: Object.fromEntries(Object.entries(keys).filter(([id]) => services.has(id))) });
  }
}

/** The old transport card's own files: a downloaded timetable of many megabytes, and what it remembered between starts. */
function clearOldTransit(): void {
  for (const key of ['canopy.commuteDelays.v1', 'canopy.trainGate.v1', 'canopy.transperthPolling']) void mmkvStorage.removeItem(key);
  try {
    const timetable = new Directory(Paths.document, 'transit');
    if (timetable.exists) timetable.delete();
  } catch {
    // Only space on the phone: the next start tries again.
  }
}

/**
 * Before, a widget kept ONE set of data from deleted cards (an object). Now it keeps a list, newest first, so a second
 * deletion no longer wipes the first. A saved (or restored-from-backup) old object becomes a list of one.
 */
function normaliseArchives(): void {
  const archived = useRootStore.getState().archived as Record<string, unknown>;
  if (!Object.values(archived).some((value) => !Array.isArray(value))) return;
  const next: Record<string, ArchiveSet[]> = {};
  for (const [type, value] of Object.entries(archived)) {
    if (Array.isArray(value)) next[type] = value as ArchiveSet[];
    else if (value && typeof value === 'object') next[type] = [{ id: `kept_${type}`, at: 0, data: value as Record<string, unknown> }];
  }
  useRootStore.setState({ archived: next });
}
