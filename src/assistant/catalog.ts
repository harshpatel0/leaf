import type { RootCard, WidgetType } from '@/data/rootStore';
import { useRootStore } from '@/data/rootStore';
import type { AssistantEntity } from '@/native/assistant';
import { cardName, cardTitle, isWidgetEnabled, WIDGETS } from '@/root/registry';
import { groupOf, stopTitle, type CommuteData } from '@/root/widgets/commute/store';
import { stationLabel } from '@/root/widgets/commute/trains';
import { notePages } from '@/root/widgets/NotesWidget';
import { plainTitle } from '@/root/widgets/notes/markdown';
import { todoLists } from '@/root/widgets/TodoWidget';
import { cityFor } from '@/root/widgets/WorldTimeWidget';

/** Other ways to say what a card is, so "open my tasks" finds the To do card. */
const ALIASES: Partial<Record<WidgetType, string[]>> = {
  commute: ['commute', 'journey'],
  todo: ['tasks', 'to do', 'todo'],
  weather: ['forecast'],
  stocks: ['shares', 'stock market'],
  sports: ['scores'],
  gps: ['map', 'navigation'],
  media: ['music player', 'player'],
  worldtime: ['world time', 'clocks'],
  reminders: ['reminders'],
  notes: ['notes'],
};

/** What kind of thing an [AssistantEntity] id points at: `cardId` or `cardId|part`. */
export const cardIdOf = (id: string) => id.split('|')[0];
export const partOf = (id: string) => id.split('|')[1] ?? '';

/**
 * Every name the assistant may be asked about, drawn from the cards on Root and nothing else: the cards
 * themselves, to-do lists, notes pages, Commute stops (and the groups they're in), World time cities and Weather places.
 */
export function buildEntities(): AssistantEntity[] {
  const { cards, disabledWidgets } = useRootStore.getState();
  const out: AssistantEntity[] = [];
  for (const card of cards) {
    if (disabledWidgets.includes(card.type) || !isWidgetEnabled(card.type)) continue;
    out.push({ kind: 'card', id: card.id, names: cardNames(card) });
    if (card.type === 'todo') {
      for (const list of todoLists(card.data as Parameters<typeof todoLists>[0])) {
        if (list.name.trim()) out.push({ kind: 'list', id: `${card.id}|${list.id}`, names: [list.name.trim()] });
      }
    } else if (card.type === 'notes') {
      // Each page of notes is called by its first line ("Shopping list").
      for (const page of notePages(card.data as Parameters<typeof notePages>[0])) {
        const title = plainTitle(page.text, '').trim();
        if (title) out.push({ kind: 'note', id: `${card.id}|${page.id}`, names: [title] });
      }
    } else if (card.type === 'commute') {
      const data = card.data as CommuteData;
      for (const stop of data.stops ?? []) {
        const names = [stopTitle(stop)];
        if (stop.kind === 'train' && stop.towards) names.push(stationLabel(stop.towards));
        const group = groupOf(data, stop)?.name.trim();
        if (group) names.push(group);
        out.push({ kind: 'stop', id: `${card.id}|${stop.id}`, names });
      }
    } else if (card.type === 'worldtime') {
      for (const zone of (card.data as { zones?: string[] }).zones ?? []) out.push({ kind: 'zone', id: zone, names: [cityFor(zone)] });
    } else if (card.type === 'weather') {
      const place = (card.data as { place?: { name: string } }).place;
      if (place?.name) out.push({ kind: 'place', id: `${card.id}|place`, names: [place.name] });
    }
  }
  return out;
}

function cardNames(card: RootCard): string[] {
  const names = [cardName(card), cardTitle(card), WIDGETS[card.type].name, ...(ALIASES[card.type] ?? [])];
  return [...new Set(names.map((n) => n.trim()).filter(Boolean))];
}
