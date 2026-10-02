import { PageId } from '@/consts/pages';
import { useRootStore, type RootCard, type WidgetType } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { buildEntities, cardIdOf, partOf } from '@/assistant/catalog';
import { useAssistantStore } from '@/assistant/store';
import { understand, type AssistantMatch } from '@/native/assistant';
import { cardTitle, isWidgetEnabled, WIDGETS } from '@/root/registry';
import { stopTitle, upcomingFor, useCommuteStore, visibleStops, type CommuteData, type CommuteStop } from '@/root/widgets/commute/store';
import { notePages } from '@/root/widgets/NotesWidget';
import { todoLists } from '@/root/widgets/TodoWidget';
import { cityFor, partsIn } from '@/root/widgets/WorldTimeWidget';

/**
 * What Leaf Assistant says back. Every word is a fixed template filled in from a card's own data - the
 * assistant never writes anything of its own - and every reply names the card it came from.
 */
export interface Reply {
  /** False when the question wasn't one the assistant answers (`say` is then the fixed explanation). */
  understood: boolean;
  intent: string;
  /** The answer, one line: "Cottesloe in 4 min". */
  say: string;
  /** More of it: the next few trains, the items on a list. */
  lines: string[];
  /** Where it came from: "From your Commute card". */
  source: string | null;
  /** The card's kind, for the icon. */
  type: WidgetType | null;
  /** Bring the card into view. */
  jump: (() => void) | null;
  jumpLabel: string | null;
  /** Asked to go there ("open my shopping list"): do it straight away rather than wait for a tap. */
  autoJump: boolean;
  /** The question couldn't be resolved: not understood, or it named something that isn't there. */
  unresolved: boolean;
}

export const REFUSAL =
  'I can only answer from your cards - your next train, your lists and notes, the weather, the traffic, what’s playing or the time. I can’t search the web or write things.';

const reply = (intent: string, say: string, rest: Partial<Reply> = {}): Reply => ({
  understood: true,
  intent,
  say,
  lines: [],
  source: null,
  type: null,
  jump: null,
  jumpLabel: null,
  autoJump: false,
  unresolved: false,
  ...rest,
});

/** Bring a card up on Root, optionally changing which page or list of it shows. */
function focus(cardId: string, patch?: Record<string, unknown>) {
  const store = useRootStore.getState();
  if (patch) store.updateCardData(cardId, patch);
  store.setCollapsed(cardId, false);
  store.setFocusCard(cardId);
  useUiStore.getState().setCurrentPage(PageId.Root);
}

const firstOf = (matches: AssistantMatch[], kind: string) => matches.find((m) => m.kind === kind);

function findCard(id: string): RootCard | null {
  return useRootStore.getState().cards.find((c) => c.id === id) ?? null;
}

function firstCardOf(type: WidgetType): RootCard | null {
  if (!isWidgetEnabled(type)) return null;
  const { cards, disabledWidgets } = useRootStore.getState();
  return disabledWidgets.includes(type) ? null : (cards.find((c) => c.type === type) ?? null);
}

const missing = (intent: string, what: string) => reply(intent, `You don’t have ${what} card on Root yet.`);

const opener = (card: RootCard, patch?: Record<string, unknown>) => ({
  type: card.type,
  source: `From your ${WIDGETS[card.type].name} card`,
  jump: () => focus(card.id, patch),
  jumpLabel: `Open ${cardTitle(card)}`,
});

// ------------------------------------------------------------------ the answers

const minutesTo = (at: number, now: number) => Math.max(0, Math.ceil((at - now) / 60_000));
const inMinutes = (m: number, approx: boolean) => (m <= 0 ? 'now' : `in ${approx ? '~' : ''}${m} min`);

function nextDeparture(question: string, matches: AssistantMatch[]): Reply {
  const named = firstOf(matches, 'stop');
  let card = named ? findCard(cardIdOf(named.id)) : null;
  let stop: CommuteStop | null = null;
  const wantsBus = /\bbus(es)?\b/i.test(question);
  const wantsTrain = /\btrains?\b/i.test(question);
  if (card && named) stop = ((card.data as CommuteData).stops ?? []).find((s) => s.id === partOf(named.id)) ?? null;
  if (!card) card = firstCardOf('commute');
  if (!card) return missing('next_departure', 'a Commute');
  if (!stop) {
    const stops = visibleStops(card.data as CommuteData);
    stop = (wantsBus ? stops.find((s) => s.kind === 'bus') : wantsTrain ? stops.find((s) => s.kind === 'train') : null) ?? stops[0] ?? null;
  }
  if (!stop) return reply('next_departure', 'Your Commute card has no station or stop yet.', { ...opener(card) });

  const now = Date.now();
  const list = upcomingFor(stop, useCommuteStore.getState(), now, 3);
  const title = stopTitle(stop);
  if (list.length === 0) return reply('next_departure', `Nothing is due from ${title} soon.`, { ...opener(card) });
  const [next, ...later] = list;
  const approx = next.kind === 'bus' && !next.live;
  const where = `${next.route ? `${next.route} ` : ''}to ${next.destination}`;
  const status = next.train?.status ? ` · ${next.train.status}` : '';
  const then = later.map((d) => inMinutes(minutesTo(d.time, now), d.kind === 'bus' && !d.live).replace('in ', '')).join(', ');
  return reply('next_departure', `${title} ${inMinutes(minutesTo(next.time, now), approx)}`, {
    lines: [`${where}${status}`, ...(then ? [`Then ${then}`] : [])],
    ...opener(card),
  });
}

function readList(matches: AssistantMatch[]): Reply {
  const list = firstOf(matches, 'list');
  const note = firstOf(matches, 'note');
  if (!list && note) {
    const noteCard = findCard(cardIdOf(note.id));
    if (noteCard) {
      const pages = notePages(noteCard.data as Parameters<typeof notePages>[0]);
      const index = Math.max(0, pages.findIndex((p) => p.id === partOf(note.id)));
      const body = (pages[index]?.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
      return reply('read_list', note.name, { lines: body.slice(1, 7), ...opener(noteCard, { page: index }) });
    }
  }
  const card = list ? findCard(cardIdOf(list.id)) : (firstCardOf('todo') ?? null);
  if (!card) return missing('read_list', 'a To do');
  const data = card.data as Parameters<typeof todoLists>[0];
  const lists = todoLists(data);
  const index = list ? Math.max(0, lists.findIndex((l) => l.id === partOf(list.id))) : Math.min(Math.max(0, data.list ?? 0), lists.length - 1);
  const chosen = lists[index];
  const name = chosen.name.trim() || 'your to-do list';
  const left = chosen.items.filter((i) => !i.done);
  const extra = left.length > 6 ? [`…and ${left.length - 6} more`] : [];
  return reply('read_list', left.length === 0 ? `Nothing left on ${name}.` : `${left.length} left on ${name}`, {
    lines: [...left.slice(0, 6).map((i) => i.text), ...extra],
    ...opener(card, { list: index }),
  });
}

/** The card the question names (a card, a list or note inside one, a stop, a place or a city), and which part of it. */
function cardFor(matches: AssistantMatch[]): { card: RootCard; patch?: Record<string, unknown> } | null {
  for (const kind of ['card', 'list', 'note', 'stop', 'place']) {
    const m = firstOf(matches, kind);
    const card = m ? findCard(cardIdOf(m.id)) : null;
    if (!m || !card) continue;
    if (kind === 'list') {
      const index = todoLists(card.data as Parameters<typeof todoLists>[0]).findIndex((l) => l.id === partOf(m.id));
      return { card, patch: index >= 0 ? { list: index } : undefined };
    }
    if (kind === 'note') {
      const index = notePages(card.data as Parameters<typeof notePages>[0]).findIndex((p) => p.id === partOf(m.id));
      return { card, patch: index >= 0 ? { page: index } : undefined };
    }
    return { card };
  }
  const world = firstOf(matches, 'zone') ? firstCardOf('worldtime') : null;
  return world ? { card: world } : null;
}

function summaryOf(intent: string, type: WidgetType, matches: AssistantMatch[], none: string): Reply {
  const place = type === 'weather' ? firstOf(matches, 'place') : null;
  const card = (place ? findCard(cardIdOf(place.id)) : null) ?? firstCardOf(type);
  if (!card) return missing(intent, none);
  return reply(intent, WIDGETS[type].summary(card), { ...opener(card) });
}

function timeNow(matches: AssistantMatch[]): Reply {
  const zone = firstOf(matches, 'zone');
  const world = firstCardOf('worldtime');
  if (zone && world) {
    const { hour, minute } = partsIn(zone.id, Date.now());
    return reply('time_now', `${cityFor(zone.id)} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, opener(world));
  }
  return reply('time_now', `It’s ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase()}`, {
    source: 'From your phone’s clock',
  });
}

function help(): Reply {
  const lines = ['“When’s my next train?”', '“What’s on my shopping list?”', '“How’s the weather?”', '“How’s the traffic?”', '“What’s playing?”', '“What time is it in Tokyo?”', '“Open my notes”'];
  return reply('help', 'I answer from your cards. Try:', { lines, source: 'Nothing leaves your phone' });
}

/**
 * Answer a typed question from the cards on Root. Null when the assistant is off or isn't in this build
 * (it never answers while off). The question itself goes nowhere: it's matched against a fixed list of
 * intents by the on-phone engine, and the reply is built from card data with templates.
 */
export function ask(question: string): Reply | null {
  if (!useAssistantStore.getState().enabled) return null;
  const text = question.trim();
  if (!text) return null;
  const understood = understand(text, buildEntities());
  if (!understood) return null;
  const { intent, matches } = understood;

  switch (intent) {
    case 'next_departure':
      return nextDeparture(text, matches);
    case 'read_list':
      return readList(matches);
    case 'open_card': {
      const target = cardFor(matches);
      if (!target) return reply(intent, 'I couldn’t find that card.', { unresolved: true });
      return reply(intent, `Opening ${cardTitle(target.card)}`, { ...opener(target.card, target.patch), autoJump: true });
    }
    case 'ask_card': {
      const target = cardFor(matches);
      if (!target) return reply(intent, 'I couldn’t find that card.', { unresolved: true });
      const { card, patch } = target;
      if (card.type === 'todo') return readList(matches.some((m) => m.kind === 'list') ? matches : [{ kind: 'card', id: card.id, name: cardTitle(card), score: 1 }]);
      if (card.type === 'commute') return nextDeparture(text, matches);
      return reply(intent, `${cardTitle(card)} · ${WIDGETS[card.type].summary(card)}`, opener(card, patch));
    }
    case 'weather':
      return summaryOf(intent, 'weather', matches, 'a Weather');
    case 'traffic':
      return summaryOf(intent, 'traffic', matches, 'a Traffic');
    case 'media':
      return summaryOf(intent, 'media', matches, 'a Media');
    case 'time_now':
      return timeNow(matches);
    case 'help':
      return help();
    case 'greet':
      return reply(intent, 'Hi. Ask me about your cards - try “when’s my next train?”');
    case 'thanks':
      return reply(intent, 'Any time.');
    default:
      return { ...reply('unknown', REFUSAL, { unresolved: true }), understood: false };
  }
}
