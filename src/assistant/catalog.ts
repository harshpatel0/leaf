import type { RootCard, WidgetType } from '@/data/rootStore';
import { useRootStore } from '@/data/rootStore';
import type { AssistantEntity } from '@/native/assistant';
import { TOPICS } from '@/assistant/topics';
import { cardName, cardTitle, isWidgetEnabled, WIDGET_ORDER, WIDGETS } from '@/root/registry';
import { groupOf, stopTitle, type CommuteData } from '@/root/widgets/commute/store';
import { stationLabel } from '@/root/widgets/commute/trains';
import { notePages } from '@/root/widgets/NotesWidget';
import { plainTitle } from '@/root/widgets/notes/markdown';
import { useAssistantStore } from '@/assistant/store';
import { todoLists } from '@/root/widgets/TodoWidget';
import { cityFor } from '@/root/widgets/WorldTimeWidget';

/** Tasks of a to-do list handed over as names the question can mention (embedding model on). */
const MAX_TASK_NAMES = 40;

/** What kind of thing an [AssistantEntity] id points at: `cardId` or `cardId|part`. */
export const cardIdOf = (id: string) => id.split('|')[0];
export const partOf = (id: string) => id.split('|')[1] ?? '';

/** A card KIND with nothing to answer from (none on Root, or switched off) is `widget:<type>`. */
export const typeOfWidgetId = (id: string) => id.replace(/^widget:/, '') as WidgetType;

/**
 * Every name the assistant may be asked about: the cards on Root (switched-off ones too, so it can say they're off),
 * every REGISTERED kind of card (so "popcorn" is understood even with none on Root - and answered with how to add or
 * turn it on), to-do lists, notes pages, Commute stops (and the groups they're in), World time cities and Weather places.
 */
export function buildEntities(): AssistantEntity[] {
  const { cards } = useRootStore.getState();
  const out: AssistantEntity[] = [];
  const answering = new Set<WidgetType>();
  for (const card of cards) {
    if (!isWidgetEnabled(card.type)) continue;
    answering.add(card.type);
    out.push({ kind: 'card', id: card.id, names: cardNames(card) });
    // A switched-off card gives nothing to read: only its own name stays (so it can say it's off), never its lists, stops or places.
    if (card.deactivated) continue;
    if (card.type === 'todo') {
      for (const list of todoLists(card.data as Parameters<typeof todoLists>[0])) {
        if (list.name.trim()) out.push({ kind: 'list', id: `${card.id}|${list.id}`, names: [list.name.trim()] });
        // With the embedding model on, each task can be named too ("cross bread off the list"): the first few dozen of a list.
        if (useAssistantStore.getState().embedding) {
          for (const item of list.items.slice(0, MAX_TASK_NAMES)) {
            if (item.text.trim()) out.push({ kind: 'task', id: `${card.id}|${list.id}|${item.id}`, names: [item.text.trim()] });
          }
        }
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
  // A kind with no card to read (none added, or switched off in Leaf → Cards) is still a thing to ask about.
  for (const type of WIDGET_ORDER) {
    if (!answering.has(type)) out.push({ kind: 'widget', id: `widget:${type}`, names: kindNames(type) });
  }
  return out;
}

function kindNames(type: WidgetType): string[] {
  return [...new Set([WIDGETS[type].name, ...(TOPICS[type].aliases ?? [])].map((n) => n.trim()).filter(Boolean))];
}

function cardNames(card: RootCard): string[] {
  const names = [cardName(card), cardTitle(card), ...kindNames(card.type)];
  return [...new Set(names.map((n) => n.trim()).filter(Boolean))];
}
