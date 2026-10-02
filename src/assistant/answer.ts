import { PageId } from '@/consts/pages';
import { useRootStore, type RootCard, type WidgetType } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { planAction, timePlace, weatherPlace } from '@/assistant/actions';
import { buildEntities, cardIdOf, partOf, typeOfWidgetId } from '@/assistant/catalog';
import { useAssistantStore } from '@/assistant/store';
import { topicFor } from '@/assistant/topics';
import { understand, type AssistantMatch } from '@/native/assistant';
import { activateCard } from '@/root/cardActivity';
import type { Command } from '@/root/commands';
import { cardTitle, isWidgetEnabled, WIDGETS } from '@/root/registry';
import { askForLocation, useGpsStore } from '@/root/widgets/gps/gpsStore';
import { stopTitle, upcomingFor, useCommuteStore, visibleStops, type CommuteData, type CommuteStop } from '@/root/widgets/commute/store';
import { notePages } from '@/root/widgets/NotesWidget';
import { todoLists, withNewTask } from '@/root/widgets/TodoWidget';
import { cityFor, describeOffset, offsetMinutes, partsIn, placesNamed } from '@/root/widgets/WorldTimeWidget';

/**
 * What Leaf Assistant says back. Every word is a fixed template filled in from a card's own data - the
 * assistant never writes anything of its own - and every reply names the card it came from.
 *
 * `ask` is PURE: it is called on every keystroke to preview the answer, so it never does anything. A thing to
 * do (start a timer, add a task, turn a card on) comes back as an `act` that the caller runs when asked to.
 */
export interface Act {
  /** The button: "Turn on Commute". */
  label: string;
  /** What it says once done. */
  doneSay: string;
  /** Only touches this phone, so it runs as soon as the question is submitted (never while typing). Otherwise a tap. */
  auto: boolean;
  /** It opens a card (a lookup), so the sheet gets out of the way after it. */
  closes: boolean;
  run: () => void | Promise<void>;
}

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
  /** Something to do: turn a card on, start a timer, add a task. */
  act: Act | null;
  /** The question couldn't be resolved: not understood, or it named something that isn't there. */
  unresolved: boolean;
}

export const REFUSAL =
  'I can only work with your cards - your trains, lists and notes, the weather, the traffic, what’s playing, the time - and do things with them, like set a timer or add a task. I can’t search the web or write things.';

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
  act: null,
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

const nameOf = (type: WidgetType) => WIDGETS[type].name;

const opener = (card: RootCard, patch?: Record<string, unknown>) => ({
  type: card.type,
  source: `From your ${nameOf(card.type)} card`,
  jump: () => focus(card.id, patch),
  jumpLabel: `Open ${cardTitle(card)}`,
});

/**
 * The card that can answer for `type` - or, when none can, a reply that says why and offers the fix: the card kind
 * is switched off (Leaf → Cards), there is no card of it yet, or the card itself is switched off (Turn on).
 * `preferred` is the card the question named, if any.
 */
function available(intent: string, type: WidgetType, preferred?: RootCard | null): { card: RootCard } | { reply: Reply } {
  const name = nameOf(type);
  if (!isWidgetEnabled(type)) {
    return {
      reply: reply(intent, `${name} is switched off.`, {
        lines: ['Turn it on under Leaf → Cards and I can answer from it.'],
        type,
        act: { label: `Turn on ${name}`, doneSay: `${name} is on.`, auto: false, closes: false, run: () => useRootStore.getState().setWidgetEnabled(type, true) },
      }),
    };
  }
  const own = useRootStore.getState().cards.filter((c) => c.type === type);
  if (own.length === 0) {
    return {
      reply: reply(intent, `You haven’t added a ${name} card yet.`, {
        type,
        act: {
          label: `Add ${name}`,
          doneSay: `${name} added to Root.`,
          auto: false,
          closes: false,
          run: () => focus(useRootStore.getState().addCard(type)),
        },
      }),
    };
  }
  const awake = own.filter((c) => !c.deactivated);
  const pick = preferred && preferred.type === type && !preferred.deactivated ? preferred : awake[0];
  if (!pick) {
    const asleep = preferred && own.includes(preferred) ? preferred : own[0];
    return {
      reply: reply(intent, `Your ${name} card is switched off.`, {
        lines: ['Turn it on and I can read it for you.'],
        type,
        act: { label: `Turn on ${cardTitle(asleep)}`, doneSay: `${name} is on - it needs a moment to update.`, auto: false, closes: false, run: () => activateCard(asleep) },
      }),
    };
  }
  return { card: pick };
}

// ------------------------------------------------------------------ the answers

const minutesTo = (at: number, now: number) => Math.max(0, Math.ceil((at - now) / 60_000));
const inMinutes = (m: number, approx: boolean) => (m <= 0 ? 'now' : `in ${approx ? '~' : ''}${m} min`);

function nextDeparture(question: string, matches: AssistantMatch[]): Reply {
  const named = firstOf(matches, 'stop');
  const namedCard = named ? findCard(cardIdOf(named.id)) : null;
  const gate = available('next_departure', 'commute', namedCard);
  if ('reply' in gate) return gate.reply;
  const card = gate.card;
  let stop: CommuteStop | null = null;
  const wantsBus = /\bbus(es)?\b/i.test(question);
  const wantsTrain = /\btrains?\b/i.test(question);
  if (named && namedCard?.id === card.id) stop = ((card.data as CommuteData).stops ?? []).find((s) => s.id === partOf(named.id)) ?? null;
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
    const gate = available('read_list', 'notes', noteCard);
    if ('reply' in gate) return gate.reply;
    const pages = notePages(gate.card.data as Parameters<typeof notePages>[0]);
    const index = Math.max(0, pages.findIndex((p) => p.id === partOf(note.id)));
    const body = (pages[index]?.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
    return reply('read_list', note.name, { lines: body.slice(1, 7), ...opener(gate.card, { page: index }) });
  }
  const gate = available('read_list', 'todo', list ? findCard(cardIdOf(list.id)) : null);
  if ('reply' in gate) return gate.reply;
  const card = gate.card;
  const data = card.data as Parameters<typeof todoLists>[0];
  const lists = todoLists(data);
  const index = list && findCard(cardIdOf(list.id))?.id === card.id ? Math.max(0, lists.findIndex((l) => l.id === partOf(list.id))) : Math.min(Math.max(0, data.list ?? 0), lists.length - 1);
  const chosen = lists[index];
  const name = chosen.name.trim() || 'your to-do list';
  const left = chosen.items.filter((i) => !i.done);
  const extra = left.length > 6 ? [`…and ${left.length - 6} more`] : [];
  return reply('read_list', left.length === 0 ? `Nothing left on ${name}.` : `${left.length} left on ${name}`, {
    lines: [...left.slice(0, 6).map((i) => i.text), ...extra],
    ...opener(card, { list: index }),
  });
}

/** Add a task: to the list the question names, or the one showing. Runs as soon as it's submitted. */
function addTask(text: string, listHint: string, matches: AssistantMatch[]): Reply {
  const listMatch = firstOf(matches, 'list');
  const gate = available('add_task', 'todo', listMatch ? findCard(cardIdOf(listMatch.id)) : null);
  if ('reply' in gate) return gate.reply;
  const card = gate.card;
  const data = card.data as Parameters<typeof todoLists>[0];
  const lists = todoLists(data);
  let index = Math.min(Math.max(0, data.list ?? 0), lists.length - 1);
  if (listMatch && findCard(cardIdOf(listMatch.id))?.id === card.id) index = Math.max(0, lists.findIndex((l) => l.id === partOf(listMatch.id)));
  else if (listHint && !/^(?:to[- ]?do|todo|tasks?|list|my list|the list|to[- ]?do list|task list)$/i.test(listHint.trim())) {
    return reply('add_task', `I can’t find a list called “${listHint.trim()}”.`, {
      lines: [`Your lists: ${lists.map((l, i) => l.name.trim() || `List ${i + 1}`).join(', ')}`],
      unresolved: true,
      ...opener(card),
    });
  }
  const name = lists[index].name.trim() || 'your to-do list';
  return reply('add_task', `Add “${text}” to ${name}`, {
    ...opener(card, { list: index }),
    act: {
      label: `Add to ${name}`,
      doneSay: `Added “${text}” to ${name}.`,
      auto: true,
      closes: false,
      run: () => {
        const fresh = findCard(card.id);
        if (!fresh) return;
        useRootStore.getState().updateCardData(card.id, { ...withNewTask({ ...(fresh.data as Parameters<typeof withNewTask>[0]), list: index }, text), list: index });
      },
    },
  });
}

/** A card's own command (the one Root's search would run), as a reply: shown first, run on submit or tap. */
function commandReply(command: Command, auto: boolean): Reply {
  if (!isWidgetEnabled(command.type)) {
    const gate = available('action', command.type);
    if ('reply' in gate) return gate.reply;
  }
  return reply('action', command.title, {
    lines: [command.sub],
    type: command.type,
    source: `With your ${nameOf(command.type)} card`,
    act: { label: command.title, doneSay: `Done · ${command.title}`, auto, closes: !auto, run: command.run },
  });
}

function cardCommand(text: string): Command | null {
  try {
    // Loaded when needed: commands.ts imports this file, so a top-level import would be a cycle.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('@/root/commands') as { parseCardCommand: (input: string) => Command | null }).parseCardCommand(text);
  } catch {
    return null;
  }
}

/** The card the question names (a card, a list or note inside one, a stop, a place or a city, or a card kind), and which part of it. */
interface Target {
  type: WidgetType;
  card: RootCard | null;
  patch?: Record<string, unknown>;
}

function cardFor(matches: AssistantMatch[]): Target | null {
  for (const kind of ['card', 'list', 'note', 'stop', 'place', 'widget']) {
    const m = firstOf(matches, kind);
    if (!m) continue;
    if (kind === 'widget') return { type: typeOfWidgetId(m.id), card: null };
    const card = findCard(cardIdOf(m.id));
    if (!card) continue;
    if (kind === 'list') {
      const index = todoLists(card.data as Parameters<typeof todoLists>[0]).findIndex((l) => l.id === partOf(m.id));
      return { type: card.type, card, patch: index >= 0 ? { list: index } : undefined };
    }
    if (kind === 'note') {
      const index = notePages(card.data as Parameters<typeof notePages>[0]).findIndex((p) => p.id === partOf(m.id));
      return { type: card.type, card, patch: index >= 0 ? { page: index } : undefined };
    }
    return { type: card.type, card };
  }
  if (firstOf(matches, 'zone')) {
    const world = useRootStore.getState().cards.find((c) => c.type === 'worldtime');
    if (world) return { type: 'worldtime', card: world };
  }
  return null;
}

// ---- a card's data, said plainly. One reader per kind where its one-line summary is thin; the rest speak their summary.

const clock = (zone: string, at: number) => {
  const { hour, minute } = partsIn(zone, at);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
};

function timeNow(matches: AssistantMatch[], question: string): Reply {
  const world = useRootStore.getState().cards.find((c) => c.type === 'worldtime' && !c.deactivated) ?? null;
  const zone = firstOf(matches, 'zone');
  if (zone && world) return reply('time_now', `${cityFor(zone.id)} ${clock(zone.id, Date.now())}`, opener(world));
  const place = timePlace(question);
  if (place) return timeIn(place, world);
  return reply('time_now', `It’s ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase()}`, { source: 'From your phone’s clock' });
}

/** The time somewhere: its city, or a country's cities, from World time's built-in list (nothing is looked up online). */
function timeIn(place: string, world: RootCard | null): Reply {
  const found = placesNamed(place);
  if (found.length === 0) {
    return reply('time_now', `I don’t know a time zone for “${place}”.`, { lines: ['I know the big cities and countries - try Nairobi, Tokyo or New York.'], unresolved: true });
  }
  const now = Date.now();
  const [first, ...rest] = found;
  const where = found.length > 1 ? first.country : `${first.city}, ${first.country}`;
  const say = found.length > 1 ? `${where}: ${first.city} ${clock(first.zone, now)}` : `${where} ${clock(first.zone, now)}`;
  const zones = ((world?.data as { zones?: string[] } | undefined)?.zones ?? []) as string[];
  const canAdd = !!world && !zones.includes(first.zone);
  return reply('time_now', say, {
    lines: [...rest.map((c) => `${c.city} ${clock(c.zone, now)}`), `${describeOffset(offsetMinutes(first.zone, now))} from here`],
    source: 'From World time’s list of places',
    type: 'worldtime',
    act:
      canAdd && world
        ? {
            label: `Add ${first.city} to World time`,
            doneSay: `${first.city} added to World time.`,
            auto: false,
            closes: false,
            run: () => useRootStore.getState().updateCardData(world.id, { zones: [first.zone, ...zones] }),
          }
        : null,
  });
}

function weatherAnswer(question: string, matches: AssistantMatch[]): Reply {
  const placeMatch = firstOf(matches, 'place');
  const gate = available('weather', 'weather', placeMatch ? findCard(cardIdOf(placeMatch.id)) : null);
  if ('reply' in gate) return gate.reply;
  const asked = weatherPlace(question);
  const current = (gate.card.data as { place?: { name: string } }).place?.name ?? '';
  // Another place than the card's: that's a lookup (it goes online when the card opens), so it's a button.
  if (asked && !placeMatch && current && !current.toLowerCase().includes(asked.toLowerCase())) {
    const command = cardCommand(`weather ${asked}`);
    if (command) return commandReply(command, false);
  }
  return reply('weather', WIDGETS.weather.summary(gate.card), { ...opener(gate.card) });
}

type PopcornTitle = { name: string; list?: string; progress?: { season: number; episode: number } };
type ReminderItem = { text: string; at: number; done: boolean };

const when = (at: number, now: number) => {
  const d = new Date(at);
  const sameDay = d.toDateString() === new Date(now).toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
  return at < now ? `overdue (${time})` : sameDay ? `today ${time}` : `${d.toLocaleDateString([], { weekday: 'short' })} ${time}`;
};

function daysTo(date: string, now: number): number {
  const [y, m, d] = date.split('-').map(Number);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, (m ?? 1) - 1, d ?? 1).getTime() - start.getTime()) / 86_400_000);
}

/** What a card has to say, from its own data. Falls back to its one-line summary. */
function readCard(card: RootCard, intent: string): Reply {
  const def = WIDGETS[card.type];
  const data = card.data as Record<string, unknown>;
  const now = Date.now();
  const base = opener(card);
  const title = cardTitle(card);

  switch (card.type) {
    case 'popcorn': {
      const titles = (data.titles as PopcornTitle[] | undefined) ?? [];
      const watching = titles.filter((t) => t.list === 'watching');
      const later = titles.filter((t) => t.list === 'watchlist');
      if (watching.length === 0 && later.length === 0) break;
      const ep = (t: PopcornTitle) => (t.progress ? ` · S${t.progress.season} E${t.progress.episode}` : '');
      return reply(intent, watching.length ? `Watching ${watching[0].name}${ep(watching[0])}` : `${later.length} on your watchlist`, {
        lines: [...watching.slice(1, 4).map((t) => `${t.name}${ep(t)}`), ...(later.length && watching.length ? [`Watchlist: ${later.slice(0, 3).map((t) => t.name).join(', ')}${later.length > 3 ? `, +${later.length - 3}` : ''}`] : later.slice(0, 4).map((t) => t.name))],
        ...base,
      });
    }
    case 'reminders': {
      const items = ((data.items as ReminderItem[] | undefined) ?? []).filter((i) => !i.done).sort((a, b) => a.at - b.at);
      if (items.length === 0) return reply(intent, 'No reminders waiting.', base);
      return reply(intent, `${items.length} reminder${items.length === 1 ? '' : 's'} · next: ${items[0].text}`, { lines: items.slice(0, 4).map((i) => `${i.text} - ${when(i.at, now)}`), ...base });
    }
    case 'countdown': {
      const events = ((data.events as { name: string; date: string }[] | undefined) ?? []).map((e) => ({ ...e, days: daysTo(e.date, now) })).filter((e) => e.days >= 0).sort((a, b) => a.days - b.days);
      if (events.length === 0) break;
      const say = (e: (typeof events)[number]) => `${e.name} - ${e.days === 0 ? 'today' : e.days === 1 ? 'tomorrow' : `${e.days} days`}`;
      return reply(intent, say(events[0]), { lines: events.slice(1, 4).map(say), ...base });
    }
    case 'news': {
      const items = (data.feed as { items?: { title: string }[] } | undefined)?.items ?? [];
      if (items.length === 0) break;
      return reply(intent, items[0].title, { lines: items.slice(1, 4).map((i) => i.title), ...base });
    }
    case 'gps': {
      const { fix } = useGpsStore.getState();
      if (!fix) return reply(intent, 'I don’t have your location yet.', { lines: ['Open the GPS card, or allow location for Leaf.'], ...base, act: preciseAct() });
      const rough = fix.accuracy != null && fix.accuracy > 150;
      return reply(intent, def.summary(card), { lines: fix.accuracy != null ? [`Accurate to about ${Math.round(fix.accuracy)} m${rough ? ' - that’s only approximate' : ''}`] : [], ...base, act: rough ? preciseAct() : null });
    }
    default:
      break;
  }
  return reply(intent, `${title} · ${def.summary(card)}`, base);
}

/** The GPS card's "Allow precise location": Android's own prompt, or its settings when it has stopped asking. */
const preciseAct = (): Act => ({
  label: 'Allow precise location',
  doneSay: 'Asked Android - the GPS card will use it.',
  auto: false,
  closes: false,
  run: () => void askForLocation(),
});

/** A question about a card kind (or a card by name): gate it (off / missing / asleep), then read it. */
function aboutType(intent: string, type: WidgetType, question: string, matches: AssistantMatch[], preferred: RootCard | null, patch?: Record<string, unknown>): Reply {
  if (type === 'commute') return nextDeparture(question, matches);
  if (type === 'todo') return readList(preferred ? [...matches.filter((m) => m.kind !== 'card'), ...(matches.some((m) => m.kind === 'list') ? [] : [{ kind: 'card', id: preferred.id, name: cardTitle(preferred), score: 1 } as AssistantMatch])] : matches);
  if (type === 'worldtime') return timeNow(matches, question);
  if (type === 'weather') return weatherAnswer(question, matches);
  const gate = available(intent, type, preferred);
  if ('reply' in gate) return gate.reply;
  const answer = readCard(gate.card, intent);
  return patch && answer.jump ? { ...answer, jump: () => focus(gate.card.id, patch) } : answer;
}

function help(): Reply {
  const lines = [
    '“When’s my next train?”',
    '“Is there traffic?”',
    '“What’s on my shopping list?”',
    '“What time is it in Kenya?”',
    '“Set a timer for 5 minutes”',
    '“Add milk to my shopping list”',
    '“Pause the music”',
    '“Open my notes”',
  ];
  return reply('help', 'I work with your cards. Try:', { lines, source: 'Nothing leaves your phone' });
}

/**
 * Answer a typed question from the cards. Null when the assistant is off or isn't in this build (it never answers
 * while off). The question goes nowhere: it is matched against fixed intents and patterns on the phone, and the
 * reply is built from card data with templates. Pure - see [Act] for how things get done.
 */
export function ask(question: string): Reply | null {
  if (!useAssistantStore.getState().enabled) return null;
  const text = question.trim();
  if (!text) return null;
  const understood = understand(text, buildEntities());
  if (!understood) return null;
  const { intent, matches } = understood;

  // Something to DO ("set a timer for 5 minutes", "add milk to my list") comes before the engine's guess at a question.
  const plan = planAction(text);
  if (plan?.kind === 'task') return addTask(plan.text, plan.listHint, matches);
  if (plan?.kind === 'command') {
    const command = cardCommand(plan.command);
    if (command) return commandReply(command, plan.auto);
    if (/^(?:pause|play|next|previous)$/.test(plan.command)) return reply('action', 'Nothing is playing right now.', { type: 'media' });
  }

  switch (intent) {
    case 'next_departure':
      return nextDeparture(text, matches);
    case 'read_list':
      return readList(matches);
    case 'open_card': {
      const topicType = topicFor(text);
      const target: Target | null = cardFor(matches) ?? (topicType ? { type: topicType, card: null } : null);
      if (!target) return reply(intent, 'I couldn’t find that card.', { unresolved: true });
      const gate = available(intent, target.type, target.card);
      // A card that's just switched off is woken by opening it, so only a missing or disabled kind stops us.
      if ('reply' in gate && (!target.card || target.card.deactivated === undefined)) return gate.reply;
      const card = target.card ?? ('card' in gate ? gate.card : null);
      if (!card) return reply(intent, 'I couldn’t find that card.', { unresolved: true });
      return reply(intent, `Opening ${cardTitle(card)}`, { ...opener(card, target.patch), autoJump: true });
    }
    case 'ask_card': {
      const target = cardFor(matches);
      if (!target) break;
      return aboutType(intent, target.type, text, matches, target.card, target.patch);
    }
    case 'weather':
      return weatherAnswer(text, matches);
    case 'traffic':
      return aboutType(intent, 'traffic', text, matches, null);
    case 'media':
      return aboutType(intent, 'media', text, matches, null);
    case 'time_now':
      return timeNow(matches, text);
    case 'help':
      return help();
    case 'greet':
      return reply(intent, 'Hi. Ask me about your cards - try “when’s my next train?”');
    case 'thanks':
      return reply(intent, 'Any time.');
    default:
      break;
  }

  // The engine didn't have a phrase for it. "Time in Kenya", a word that belongs to a card ("any good movies on?"),
  // or a command a card already understands - before giving up.
  if (/\btime\b/i.test(text) && timePlace(text)) return timeNow(matches, text);
  const topic = topicFor(text);
  if (topic) return aboutType('topic', topic, text, matches, cardFor(matches)?.type === topic ? cardFor(matches)!.card : null);
  const command = cardCommand(text);
  if (command) return commandReply(command, false);
  return { ...reply('unknown', REFUSAL, { unresolved: true }), understood: false };
}
