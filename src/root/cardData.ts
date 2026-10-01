import { useRootStore, type WidgetType } from '@/data/rootStore';
import { clearSongCache } from '@/root/live/songInfo';
import { WIDGETS } from '@/root/registry';
import { clearDownloadedTimetable } from '@/root/widgets/commute/store';

/**
 * Erases everything saved for a widget: what was kept from deleted cards, and what its cards still
 * on Root hold - those stay on Root, starting empty as a brand-new card does. Anything a card had
 * scheduled (a timer's alarm) is cancelled as its data goes. An Android widget card has no data of
 * its own (it hosts another app's widget), so only its leftovers are dropped.
 */
export function clearCardData(type: WidgetType): void {
  const root = useRootStore.getState();
  root.forgetArchived(type);
  // Commute's downloaded bus timetable lives on disk, not in the cards.
  if (type === 'commute') void clearDownloadedTimetable();
  // The Media card's kept lyrics and Genius summaries live on disk too.
  if (type === 'media') clearSongCache();
  if (type === 'android') return;

  const def = WIDGETS[type];
  const holding = root.cards.filter((card) => card.type === type && Object.keys(card.data).length > 0);
  for (const card of holding) def?.onRemove?.(card);
  if (holding.length === 0) return;
  const ids = new Set(holding.map((card) => card.id));
  useRootStore.setState((state) => ({
    cards: state.cards.map((card) => (ids.has(card.id) ? { ...card, data: {}, updatedAt: Date.now() } : card)),
  }));
}
