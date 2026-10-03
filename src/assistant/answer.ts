import { Linking } from 'react-native';

import { PageId } from '@/consts/pages';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { launchApp } from '@/native/apps';
import { runAsAssistant } from '@/data/requestLog';
import { useRootStore, type RootCard, type WidgetType } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { fitToCommand, planAction, timePlace, untilTarget, weatherPlace, type Plan } from '@/assistant/actions';
import { buildEntities, cardIdOf, partOf, typeOfWidgetId } from '@/assistant/catalog';
import { assistantUsesDeleted, assistantUsesTempCards, useAssistantStore } from '@/assistant/store';
import { busRouteIn, definitionOf, explicitSearch, flightCodeIn, subjectOf } from '@/assistant/specifiers';
import { busWhereLookup, isNeeds, lookupFor, namesStation, webLookup, type Looked, type Lookup, type Needs } from '@/assistant/lookups';
import { addReminder, addTitle, clearDoneTasks, daysUntil, findTask, findTitle, moveTitle, popcornTitles, removeTask, removeTitle, setProgress, setTaskDone, stopwatchAction, stopwatchRunning, timerAction, timerState } from '@/assistant/doers';
import { nextOf, stepEpisode } from '@/root/widgets/PopcornWidget';
import { topicFor } from '@/assistant/topics';
import { syncEmbedding, understand, type AssistantMatch } from '@/native/assistant';
import { THEME_LABEL } from '@/consts/colors';
import { activateCard, canDeactivate, deactivateCard } from '@/root/cardActivity';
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
  /** The button: "Turn on TransTrack". */
  label: string;
  /** What it says once done. */
  doneSay: string;
  /** Only touches this phone, so it runs as soon as the question is submitted (never while typing). Otherwise a tap. */
  auto: boolean;
  /** It opens a card (a lookup), so the sheet gets out of the way after it. */
  closes: boolean;
  /** Its answer arrives when it finishes (it returns an [ActResult]): the sheet shows it, so run it there, not from a command row. */
  shows?: boolean;
  /** An offer made beside a "couldn't resolve that" ("Look up “internet”"), not what was asked for: a No can sit with it. */
  offer?: boolean;
  run: () => void | ActResult | Promise<void | ActResult>;
}

/** What an act found out, to put in place of the question's reply. */
export interface ActResult {
  say: string;
  lines?: string[];
  /** What to offer next - "Keep it as a Weather card". */
  then?: Act;
  /** More to offer beside it (a second place to open). */
  more?: Act[];
}

export interface Reply {
  /** False when the question wasn't one the assistant answers (`say` is then the fixed explanation). */
  understood: boolean;
  intent: string;
  /** The answer, one line: "Cottesloe in 4 min". */
  say: string;
  /** More of it: the next few trains, the items on a list. */
  lines: string[];
  /** Where it came from: "From your TransTrack card". */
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

/** The stand-in for a deleted card whose saved data is being read (Settings → Leaf Assistant → deleted cards' data). Never on Root. */
const DELETED_ID = 'deleted-card';

const opener = (card: RootCard, patch?: Record<string, unknown>) =>
  card.id === DELETED_ID
    ? {
        type: card.type,
        source: `From a deleted ${nameOf(card.type)} card - Settings → Card data erases it`,
        // Bringing the card back restores exactly what it kept.
        jump: () => focus(useRootStore.getState().addCard(card.type)),
        jumpLabel: `Bring back ${nameOf(card.type)}`,
      }
    : {
        type: card.type,
        source: `From your ${nameOf(card.type)} card`,
        jump: () => focus(card.id, patch),
        jumpLabel: `Open ${cardTitle(card)}`,
      };

/**
 * The card that can answer for `type` - or, when none can, a reply that says why and offers the fix: the card kind
 * is switched off (Leaf → Cards), there is no card of it yet, or the card itself is switched off (Turn on).
 * `preferred` is the card the question named, if any.
 */
function available(intent: string, type: WidgetType, preferred?: RootCard | null, ask?: { question: string }, reading = false): { card: RootCard } | { reply: Reply } {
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
  if (own.length === 0 && reading && assistantUsesDeleted() && WIDGETS[type].polls !== true) {
    // Read-only questions can use what a deleted card kept (when that's switched on): never changed, never put on Root.
    const kept = useRootStore.getState().archived[type];
    if (kept && Object.keys(kept).length > 0) return { card: { id: DELETED_ID, type, collapsed: true, updatedAt: 0, data: kept } };
  }
  if (own.length === 0) {
    // Settings → Leaf Assistant → look things up without a card: the answer is fetched, never a card to add first.
    if (ask && WIDGETS[type].polls === true) {
      const found = lookupFor(type, ask.question);
      // Not knowing what to look up is said either way; the fetching itself is the setting's.
      if (found && isNeeds(found)) return { reply: needsReply(intent, type, found) };
      if (found && assistantUsesTempCards()) return { reply: lookupReply(intent, type, found) };
    }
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

// ------------------------------------------------------------------ one-time answers, no card

/**
 * The reply that offers a lookup - the sentence it will fetch - and, when the question is submitted, runs it. Nothing
 * is added to Root: it reads the same data the card would (see lookups.ts). It goes online, so it waits for go.
 */
/** No card and nothing in the question to go on: it doesn't know, and says what would tell it. */
function needsReply(intent: string, type: WidgetType, found: Needs): Reply {
  return reply(intent, found.needs.say, { lines: found.needs.lines, type });
}

function lookupReply(intent: string, type: WidgetType, lookup: Lookup): Reply {
  return reply(intent, `Looking up ${lookup.name}`, {
    lines: ['Fetched just for this answer - no card is added.'],
    type,
    source: 'Press go - this goes online',
    act: { label: `Look up ${lookup.name}`, doneSay: '', auto: true, closes: false, shows: true, run: () => runLookup(type, lookup) },
  });
}

/** The buttons after a lookup: more of it, Keep it as a card, then each place to open. The first is the main one, the rest sit beside it. */
function followUps(type: WidgetType, found: Looked): { then?: Act; more?: Act[] } {
  const acts: Act[] = [];
  const { keep, opens, readMore } = found;
  if (readMore) acts.push({ label: 'Read more', doneSay: '', auto: false, closes: false, shows: true, run: async () => ({ ...(await readMore()), ...followUps(type, { ...found, readMore: undefined }) }) });
  if (keep) {
    const keepType = found.keepType ?? type;
    const name = nameOf(keepType);
    acts.push({ label: `Keep it as a ${name} card`, doneSay: `${name} added to Root.`, auto: false, closes: true, run: () => focus(useRootStore.getState().addCard(keepType, keep)) });
  }
  for (const open of opens ?? []) acts.push({ label: open.label, doneSay: `Opened ${open.label.replace(/^(?:Read on|Search) /, '')}.`, auto: false, closes: true, run: () => void Linking.openURL(open.url) });
  return acts.length ? { then: acts[0], more: acts.slice(1) } : {};
}

async function runLookup(type: WidgetType, lookup: Lookup): Promise<ActResult> {
  try {
    // The connection log marks what this fetches as Leaf Assistant's.
    const found = await runAsAssistant(type === 'duckduckgo' ? [type, 'wikipedia', 'websearch'] : [type], () => lookup.run());
    if (!found) return { say: `I couldn’t find ${lookup.name}.`, lines: ['Check the name, or add the card on Root to set it up.'] };
    return {
      say: found.say,
      lines: found.lines,
      // The answer was one-time: it can be read further, put on Root as a real card (set up the same way), or opened where it came from.
      ...followUps(type, found),
    };
  } catch {
    return { say: 'I couldn’t look that up - are you online?' };
  }
}

// ------------------------------------------------------------------ the answers

const minutesTo = (at: number, now: number) => Math.max(0, Math.ceil((at - now) / 60_000));
const inMinutes = (m: number, approx: boolean) => (m <= 0 ? 'now' : `in ${approx ? '~' : ''}${m} min`);

function nextDeparture(question: string, matches: AssistantMatch[]): Reply {
  const named = firstOf(matches, 'stop');
  const namedCard = named ? findCard(cardIdOf(named.id)) : null;
  // A station you name that isn't one of the card's stops ("next train from Perth"): that station, not the card's first.
  if (!named && assistantUsesTempCards() && namesStation(question)) {
    const found = lookupFor('commute', question);
    if (found && !isNeeds(found)) return lookupReply('next_departure', 'commute', found);
  }
  const gate = available('next_departure', 'commute', namedCard, { question });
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
  if (!stop) return reply('next_departure', 'Your TransTrack card has no station or stop yet.', { ...opener(card) });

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
    const gate = available('read_list', 'notes', noteCard, undefined, true);
    if ('reply' in gate) return gate.reply;
    const pages = notePages(gate.card.data as Parameters<typeof notePages>[0]);
    const index = Math.max(0, pages.findIndex((p) => p.id === partOf(note.id)));
    const body = (pages[index]?.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
    return reply('read_list', note.name, { lines: body.slice(1, 7), ...opener(gate.card, { page: index }) });
  }
  const gate = available('read_list', 'todo', list ? findCard(cardIdOf(list.id)) : null, undefined, true);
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
  // No To do card yet: it holds your own tasks, so it's made for real, with this one on it.
  if (isWidgetEnabled('todo') && !useRootStore.getState().cards.some((c) => c.type === 'todo')) {
    return reply('add_task', `Add “${text}” to a new To do card`, {
      type: 'todo',
      act: { label: 'Add it', doneSay: `Added “${text}” - there’s a To do card on Root now.`, auto: true, closes: false, run: () => void focus(useRootStore.getState().addCard('todo', withNewTask({}, text))) },
    });
  }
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
    act: { label: command.title, doneSay: `Done · ${command.title}`, auto, closes: !auto, run: () => runAsAssistant([command.type], async () => void (await command.run())) },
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

/** A Weather card's answer: its place and what it's like. */
function readWeather(card: RootCard): Reply {
  const place = (card.data as { place?: { name: string } }).place?.name;
  const summary = WIDGETS.weather.summary(card);
  return reply('weather', place ? `${place}: ${summary}` : summary, { ...opener(card) });
}

function weatherAnswer(question: string, matches: AssistantMatch[]): Reply {
  const placeMatch = firstOf(matches, 'place');
  const asked = weatherPlace(question);
  if (!isWidgetEnabled('weather')) {
    const off = available('weather', 'weather');
    if ('reply' in off) return off.reply;
  }
  const cards = useRootStore.getState().cards.filter((c) => c.type === 'weather' && !c.deactivated);
  const showsAsked = (c: RootCard) => !!asked && ((c.data as { place?: { name: string } }).place?.name ?? '').toLowerCase().includes(asked.toLowerCase());
  // A place no card shows ("weather in Nairobi"): looked up on its own - no card to add - or, with that switched off, a button.
  if (asked && !placeMatch && !cards.some(showsAsked)) {
    if (assistantUsesTempCards()) {
      const found = lookupFor('weather', question);
      if (found && !isNeeds(found)) return lookupReply('weather', 'weather', found);
    }
    const command = cardCommand(`weather ${asked}`);
    if (command) return commandReply(command, false);
  }
  const preferred = placeMatch ? findCard(cardIdOf(placeMatch.id)) : asked ? (cards.find(showsAsked) ?? null) : null;
  const gate = available('weather', 'weather', preferred, { question });
  if ('reply' in gate) return gate.reply;
  return readWeather(gate.card);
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
  const gate = available(intent, type, preferred, { question }, true);
  if ('reply' in gate) return gate.reply;
  const answer = readCard(gate.card, intent);
  return patch && answer.jump ? { ...answer, jump: () => focus(gate.card.id, patch) } : answer;
}

// ---- things to do: each is shown as a sentence first (the preview while typing) and done when it's submitted

const doing = (intent: string, say: string, act: Act, rest: Partial<Reply> = {}) => reply(intent, say, { act, ...rest });

/** "Today 5:00 pm", "Tomorrow 9:00 am", "Fri 3:00 pm". */
function whenWords(at: number, now: number): string {
  const day = (x: number) => new Date(new Date(x).getFullYear(), new Date(x).getMonth(), new Date(x).getDate()).getTime();
  const diff = Math.round((day(at) - day(now)) / 86_400_000);
  const time = new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
  const label = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : new Date(at).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return `${label} ${time}`;
}

const TINDER = 'com.tinder';
const FLIRT_LINES = [
  'Flattered, but I’m a launcher assistant - my love life is mostly your to-do list. There’s an app built for this, though.',
  'I’d say yes, but I live in your phone and I’m terrible at dinner. Maybe try an app made for finding someone?',
  'You deserve better than a sidekick that lives next to your calendar. There’s an app for that.',
  'I’m married to my work - mostly your trains and shopping lists. Tinder, on the other hand, is looking for you.',
];

/** A joke request ("will you marry me"): a light answer, and a button to get Tinder - or open it, when it's already installed. */
function flirtReply(text: string): Reply {
  // Picked from the words, so the same question always gets the same answer.
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  const installed = useInstalledAppsStore.getState().apps.some((app) => app.packageName === TINDER);
  return doing('joke', FLIRT_LINES[hash % FLIRT_LINES.length], {
    label: installed ? 'Open Tinder' : 'Get Tinder',
    doneSay: installed ? 'Good luck out there.' : 'Opening Tinder on Google Play. Good luck out there.',
    auto: false,
    closes: true,
    run: () => {
      if (installed && launchApp(TINDER)) return;
      void Linking.openURL(`market://details?id=${TINDER}`).catch(() => Linking.openURL(`https://play.google.com/store/apps/details?id=${TINDER}`));
    },
  });
}

const POPCORN_LIST_LABEL = { watching: 'Watching', watchlist: 'your watchlist', watched: 'Watched' } as const;

/**
 * Popcorn: move an episode on or back, set the episode, mark a show watched, put one on the watchlist or Watching, or take one off.
 * Everything that only touches the card runs as soon as it's asked; adding a title that isn't saved yet looks it up on TMDB, so that
 * waits for a tap.
 */
function popcornReply(plan: Extract<Plan, { kind: 'popcorn' }>): Reply {
  const gate = available('popcorn', 'popcorn');
  if ('reply' in gate) return gate.reply;
  const card = gate.card;
  const base = opener(card);
  const titles = popcornTitles(card);
  const prefer = plan.op === 'watchlist' ? undefined : plan.op === 'watching' ? 'watchlist' : plan.op === 'watched' ? 'watching' : plan.op === 'remove' ? undefined : 'watching';
  const saved = findTitle(titles, plan.text, prefer);
  const asked = `“${plan.text}”`;

  // Putting something on a list: moved if it's already saved, looked up on TMDB (a tap) if it isn't.
  if (plan.op === 'watchlist' || plan.op === 'watching') {
    const list = plan.op;
    if (saved) {
      if (saved.list === list) return reply('popcorn', `“${saved.name}” is already on ${POPCORN_LIST_LABEL[list]}.`, base);
      return doing('popcorn', `Move “${saved.name}” to ${POPCORN_LIST_LABEL[list]}`, { label: 'Move it', doneSay: `“${saved.name}” is on ${POPCORN_LIST_LABEL[list]}.`, auto: true, closes: false, run: () => moveTitle(card.id, saved.key, list) }, base);
    }
    return doing(
      'popcorn',
      `Add ${asked} to ${POPCORN_LIST_LABEL[list]}`,
      {
        label: `Add ${plan.text}`,
        doneSay: `Added ${asked}.`,
        auto: false,
        closes: false,
        shows: true,
        run: async (): Promise<ActResult> => {
          const added = await addTitle(card.id, plan.text, list);
          return added.ok ? { say: `Added “${added.title.name}”${added.title.year ? ` (${added.title.year})` : ''} to ${POPCORN_LIST_LABEL[list]}.` } : { say: added.reason };
        },
      },
      { lines: ['Looks it up on TMDB - the one thing this does online.'], ...base },
    );
  }

  if (!saved) return reply('popcorn', `I can’t find ${asked} in your Popcorn card.`, { lines: ['Add it first - “add it to my watchlist”.'], ...base });
  const name = `“${saved.name}”`;

  if (plan.op === 'remove') return doing('popcorn', `Remove ${name} from Popcorn`, { label: 'Remove it', doneSay: `Removed ${name}.`, auto: true, closes: false, run: () => removeTitle(card.id, saved.key) }, base);
  if (plan.op === 'watched') {
    if (saved.list === 'watched') return reply('popcorn', `${name} is already on Watched.`, base);
    return doing('popcorn', `Mark ${name} as watched`, { label: 'Mark watched', doneSay: `${name} is on Watched.`, auto: true, closes: false, run: () => moveTitle(card.id, saved.key, 'watched') }, base);
  }

  // Episodes: only TV has them.
  if (saved.type !== 'tv') return reply('popcorn', `${name} is a movie - it has no episodes.`, base);
  const on = saved.list === 'watching' ? saved.progress : undefined;
  if (plan.op === 'set') {
    const season = plan.season ?? 1;
    const episode = plan.episode ?? 1;
    const inSeason = saved.seasons[season - 1];
    if (saved.seasons.length > 0 && (season > saved.seasons.length || (inSeason && episode > inSeason) || season < 1 || episode < 1)) {
      return reply('popcorn', `${name} has no season ${season} episode ${episode}.`, { lines: [saved.seasons.map((n, i) => `Season ${i + 1}: ${n} episodes`).slice(0, 6).join(' · ')], ...base });
    }
    return doing('popcorn', `Set ${name} to S${season} E${episode}`, { label: `Go to S${season} E${episode}`, doneSay: `${name} is on S${season} E${episode}.`, auto: true, closes: false, run: () => setProgress(card.id, saved.key, { season, episode }) }, base);
  }
  if (!on) {
    // Not being watched yet: it starts from the first episode.
    return doing('popcorn', `Start ${name} at S1 E1`, { label: 'Start watching', doneSay: `${name} is on S1 E1.`, auto: true, closes: false, run: () => setProgress(card.id, saved.key, { season: 1, episode: 1 }) }, { lines: [`It wasn’t on Watching yet.`], ...base });
  }
  if (plan.op === 'next') {
    const next = nextOf(saved);
    if (!next) {
      return doing('popcorn', `${name} is on its last episode (S${on.season} E${on.episode}).`, { label: 'Mark watched', doneSay: `${name} is on Watched.`, auto: false, closes: false, run: () => moveTitle(card.id, saved.key, 'watched') }, base);
    }
    return doing('popcorn', `Move ${name} on to S${next.season} E${next.episode}`, { label: 'Next episode', doneSay: `${name} is on S${next.season} E${next.episode}.`, auto: true, closes: false, run: () => setProgress(card.id, saved.key, next) }, { lines: [`Was S${on.season} E${on.episode}`], ...base });
  }
  const back = stepEpisode(saved, -1);
  if (back.season === on.season && back.episode === on.episode) return reply('popcorn', `${name} is already on its first episode.`, base);
  return doing('popcorn', `Move ${name} back to S${back.season} E${back.episode}`, { label: 'Back an episode', doneSay: `${name} is on S${back.season} E${back.episode}.`, auto: true, closes: false, run: () => setProgress(card.id, saved.key, back) }, { lines: [`Was S${on.season} E${on.episode}`], ...base });
}

/** "Tick off Severance" when no task says that but a saved title does: it's the show that's done. */
function popcornTickOff(text: string): Reply | null {
  const popcorn = useRootStore.getState().cards.find((c) => c.type === 'popcorn' && !c.deactivated);
  if (!popcorn || !isWidgetEnabled('popcorn')) return null;
  if (!findTitle(popcornTitles(popcorn), text, 'watching', 0.85)) return null;
  // A task of that name on any to-do list means it's the task.
  const lists = useRootStore.getState().cards.filter((c) => c.type === 'todo').flatMap((c) => todoLists(c.data as Parameters<typeof todoLists>[0]));
  if (findTask(lists, text, 'open', 0, null)) return null;
  return popcornReply({ kind: 'popcorn', op: 'watched', text });
}

function reminderReply(plan: Extract<Plan, { kind: 'reminder' }>): Reply {
  const gate = isWidgetEnabled('reminders') ? null : available('reminder', 'reminders');
  if (gate && 'reply' in gate) return gate.reply;
  const when = whenWords(plan.at, Date.now());
  return doing('reminder', `Remind you to ${plan.text.charAt(0).toLowerCase()}${plan.text.slice(1)}`, { label: 'Set the reminder', doneSay: `Reminder set · ${when}`, auto: true, closes: false, run: () => addReminder(plan.text, plan.at) }, { lines: [when], type: 'reminders', source: 'With your Reminders card' });
}

function taskOpReply(plan: Extract<Plan, { kind: 'task-op' }>, matches: AssistantMatch[]): Reply {
  const listMatch = firstOf(matches, 'list');
  const gate = available('task', 'todo', listMatch ? findCard(cardIdOf(listMatch.id)) : null);
  if ('reply' in gate) return gate.reply;
  const card = gate.card;
  const data = card.data as Parameters<typeof todoLists>[0];
  const lists = todoLists(data);
  const showing = Math.min(Math.max(0, data.list ?? 0), lists.length - 1);
  let only: number | null = null;
  if (listMatch && findCard(cardIdOf(listMatch.id))?.id === card.id) only = Math.max(0, lists.findIndex((l) => l.id === partOf(listMatch.id)));
  const nameOfList = (i: number) => lists[i].name.trim() || 'your to-do list';
  const base = opener(card, { list: only ?? showing });

  if (plan.op === 'clear-done') {
    const at = only ?? showing;
    const count = lists[at].items.filter((i) => i.done).length;
    if (count === 0) return reply('task', `Nothing ticked off on ${nameOfList(at)}.`, base);
    return doing('task', `Clear ${count} done task${count === 1 ? '' : 's'} from ${nameOfList(at)}`, { label: 'Clear them', doneSay: `Cleared ${count} from ${nameOfList(at)}.`, auto: true, closes: false, run: () => clearDoneTasks(card.id, at) }, base);
  }

  const wantDone = plan.op === 'undone' ? 'done' : 'open';
  const hit = findTask(lists, plan.text, wantDone, showing, only);
  if (!hit) {
    const left = lists[only ?? showing].items.filter((i) => !i.done).map((i) => i.text);
    return reply('task', `I can’t find “${plan.text}” on ${nameOfList(only ?? showing)}.`, { lines: left.slice(0, 5), ...base });
  }
  const where = nameOfList(hit.list);
  if (plan.op === 'done') {
    if (hit.done) return reply('task', `“${hit.text}” is already ticked off.`, base);
    return doing('task', `Tick off “${hit.text}”`, { label: 'Tick it off', doneSay: `Ticked off “${hit.text}”.`, auto: true, closes: false, run: () => setTaskDone(card.id, hit, true) }, { lines: [where], ...base });
  }
  if (plan.op === 'undone') {
    if (!hit.done) return reply('task', `“${hit.text}” isn’t ticked off.`, base);
    return doing('task', `Untick “${hit.text}”`, { label: 'Untick it', doneSay: `“${hit.text}” is back on the list.`, auto: true, closes: false, run: () => setTaskDone(card.id, hit, false) }, { lines: [where], ...base });
  }
  return doing('task', `Remove “${hit.text}” from ${where}`, { label: 'Remove it', doneSay: `Removed “${hit.text}”.`, auto: true, closes: false, run: () => removeTask(card.id, hit) }, base);
}

function timerReply(op: 'pause' | 'resume' | 'reset'): Reply {
  const gate = available('timer', 'timer');
  if ('reply' in gate) return gate.reply;
  const card = useRootStore.getState().cards.find((c) => c.type === 'timer' && timerState(c) !== 'idle') ?? gate.card;
  const state = timerState(card);
  const base = opener(card);
  if (state === 'idle') return reply('timer', 'No timer is running.', base);
  if (op === 'pause') return state === 'paused' ? reply('timer', 'The timer is already paused.', base) : doing('timer', 'Pause the timer', { label: 'Pause it', doneSay: 'Timer paused.', auto: true, closes: false, run: () => timerAction(card.id, 'pause') }, base);
  if (op === 'resume') return state === 'running' ? reply('timer', 'The timer is already running.', base) : doing('timer', 'Resume the timer', { label: 'Resume it', doneSay: 'Timer running again.', auto: true, closes: false, run: () => timerAction(card.id, 'resume') }, base);
  return doing('timer', 'Cancel the timer', { label: 'Cancel it', doneSay: 'Timer cancelled.', auto: true, closes: false, run: () => timerAction(card.id, 'reset') }, base);
}

function stopwatchReply(op: 'stop' | 'lap' | 'reset'): Reply {
  const gate = available('stopwatch', 'stopwatch');
  if ('reply' in gate) return gate.reply;
  const card = gate.card;
  const base = opener(card);
  const running = stopwatchRunning(card);
  if (op === 'reset') return doing('stopwatch', 'Reset the stopwatch', { label: 'Reset it', doneSay: 'Stopwatch reset.', auto: true, closes: false, run: () => stopwatchAction(card.id, 'reset') }, base);
  if (!running) return reply('stopwatch', 'The stopwatch isn’t running.', base);
  return op === 'stop'
    ? doing('stopwatch', 'Stop the stopwatch', { label: 'Stop it', doneSay: 'Stopwatch stopped.', auto: true, closes: false, run: () => stopwatchAction(card.id, 'stop') }, base)
    : doing('stopwatch', 'Mark a lap', { label: 'Lap', doneSay: 'Lap marked.', auto: true, closes: false, run: () => stopwatchAction(card.id, 'lap') }, base);
}

function themeReply(theme: 'light' | 'dark' | 'focus' | 'sun'): Reply {
  const label = THEME_LABEL[theme];
  if (useUiStore.getState().theme === theme) return reply('theme', `Already using the ${label} theme.`);
  return doing('theme', `Switch to the ${label} theme`, { label: `Use ${label}`, doneSay: `Now using the ${label} theme.`, auto: true, closes: false, run: () => useUiStore.getState().setTheme(theme) });
}

/** Turn a card on or off (Leaf's Cards switches, or a card's own Turn on), or add one. */
function powerReply(plan: Extract<Plan, { kind: 'power' }>, matches: AssistantMatch[]): Reply {
  const type = cardFor(matches)?.type ?? topicFor(plan.target);
  if (!type) return reply('power', `I couldn’t find a card called “${plan.target}”.`, { unresolved: true });
  const name = nameOf(type);
  const { cards } = useRootStore.getState();
  const own = cards.filter((c) => c.type === type);
  const kindOn = isWidgetEnabled(type);

  if (plan.op === 'add') {
    if (WIDGETS[type].hiddenFromPicker) return reply('power', `${name} cards are added from Add widget.`, { type });
    return doing('power', `Add a ${name} card`, { label: `Add ${name}`, doneSay: `${name} added to Root.`, auto: true, closes: false, run: () => { if (!kindOn) useRootStore.getState().setWidgetEnabled(type, true); focus(useRootStore.getState().addCard(type)); } }, { type });
  }
  if (plan.op === 'on') {
    if (!kindOn) return doing('power', `Turn on ${name}`, { label: `Turn on ${name}`, doneSay: `${name} is on.`, auto: true, closes: false, run: () => useRootStore.getState().setWidgetEnabled(type, true) }, { type });
    const asleep = own.filter((c) => c.deactivated);
    if (asleep.length === 0) return reply('power', own.length ? `${name} is already on.` : `${name} is on - you haven’t added a card yet.`, { type });
    return doing('power', `Turn on ${name}`, { label: `Turn on ${name}`, doneSay: `${name} is on.`, auto: true, closes: false, run: () => asleep.forEach((c) => activateCard(c)) }, { type });
  }
  if (!kindOn) return reply('power', `${name} is already switched off.`, { type });
  // Cards that ask the web can be switched off one by one (they keep their place and wake with a tap); the rest, as a kind.
  const awake = own.filter((c) => !c.deactivated && canDeactivate(c));
  if (awake.length > 0) return doing('power', `Turn off ${name}`, { label: `Turn off ${name}`, doneSay: `${name} is off - it won’t fetch or notify until you turn it on.`, auto: true, closes: false, run: () => awake.forEach((c) => deactivateCard(c)) }, { type });
  if (own.length > 0 && own.every((c) => c.deactivated)) return reply('power', `${name} is already off.`, { type });
  return doing('power', `Turn off ${name}`, { label: `Turn off ${name}`, doneSay: `${name} is switched off (Leaf → Cards turns it back on).`, auto: true, closes: false, run: () => useRootStore.getState().setWidgetEnabled(type, false) }, { type, lines: ['Its cards are kept, with what they hold.'] });
}

function dateReply(): Reply {
  const now = new Date();
  return reply('date', now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }), { lines: [String(now.getFullYear())], source: 'From your phone’s clock' });
}

/** "How many days until…": one of the Countdown card's events, or a date that comes round every year. Null when it isn't one. */
function untilReply(target: string): Reply | null {
  const found = daysUntil(target, Date.now());
  if (!found) return null;
  const say = found.days === 0 ? `${found.name} is today` : found.days === 1 ? `${found.name} is tomorrow` : `${found.name} in ${found.days} days`;
  const lines = [found.date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })];
  return found.card ? reply('until', say, { lines, ...opener(found.card) }) : reply('until', say, { lines, source: 'A date that comes round every year' });
}

/** DuckDuckGo for a question: its instant answer, looked up on go - or (with lookups off) the DuckDuckGo card's own command. */
function duckDuckGoReply(text: string): Reply {
  // Wikipedia answers these too, so only both being off stops it.
  if (!isWidgetEnabled('duckduckgo') && !isWidgetEnabled('wikipedia')) {
    const off = available('duckduckgo', 'duckduckgo');
    if ('reply' in off) return off.reply;
  }
  if (assistantUsesTempCards()) {
    const found = lookupFor('duckduckgo', text);
    if (found) return isNeeds(found) ? needsReply('duckduckgo', 'duckduckgo', found) : lookupReply('duckduckgo', 'duckduckgo', found);
  }
  const query = explicitSearch(text) ?? definitionOf(text) ?? text;
  const command = cardCommand(`ddg ${query}`);
  return command ? commandReply(command, false) : reply('duckduckgo', REFUSAL, { unresolved: true });
}

function help(): Reply {
  const lines = [
    '“When’s my next train?”',
    '“Is there traffic?”',
    '“What’s on my shopping list?”',
    '“What time is it in Kenya?”',
    '“Set a timer for 5 minutes”',
    '“Add milk to my shopping list”',
    '“Who was Ada Lovelace?”',
    '“Search the web for black holes”',
    '“News from BBC”',
    '“Look up the movie Inception”',
    '“Remind me to call mum at 5pm”',
    '“Tick off milk”',
    '“Next episode of Severance”',
    '“Add Dune to my watchlist”',
    '“Pause the timer”',
    '“Pause the music”',
    '“How many days until Christmas?”',
    '“Turn off the commute card”',
    '“Switch to the light theme”',
    '“Open my notes”',
  ];
  return reply('help', 'I work with your cards. Try:', { lines, source: 'Nothing leaves your phone' });
}

/**
 * What a question that couldn't be resolved is offered instead: to look up exactly what was asked about ("what is the internet" →
 * "Look up “internet”"), on a tap - it goes online only then. Anything that already has its own button keeps it.
 */
export function ask(question: string): Reply | null {
  const answer = answerFor(question);
  if (!answer || !answer.unresolved || answer.act || answer.intent !== 'unknown') return answer;
  const subject = subjectOf(question.trim());
  if (!subject) return answer;
  const lookup = webLookup(subject, true);
  return {
    ...answer,
    source: 'Goes online only when you tap',
    act: { label: `Look up ${subject}`, doneSay: '', auto: false, closes: false, shows: true, offer: true, run: () => runLookup('duckduckgo', lookup) },
  };
}

/**
 * Answer a typed question from the cards. Null when the assistant is off or isn't in this build (it never answers
 * while off). The question goes nowhere: it is matched against fixed intents and patterns on the phone, and the
 * reply is built from card data with templates. Pure - see [Act] for how things get done.
 */
function answerFor(question: string): Reply | null {
  if (!useAssistantStore.getState().enabled) return null;
  const text = question.trim();
  if (!text) return null;
  // The optional embedding model is loaded (or dropped) to match its setting.
  syncEmbedding(useAssistantStore.getState().embedding);
  const understood = understand(text, buildEntities());
  if (!understood) return null;
  const { intent, matches } = understood;

  // Something to DO ("set a timer for 5 minutes", "add milk to my list") comes before the engine's guess at a question.
  const plan = planAction(text);
  if (plan?.kind === 'task') return addTask(plan.text, plan.listHint, matches);
  // "Tick off Severance" is the show when no task says that and a Popcorn title does.
  if (plan?.kind === 'task-op' && plan.op === 'done') {
    const show = popcornTickOff(plan.text);
    if (show) return show;
  }
  if (plan?.kind === 'popcorn') return popcornReply(plan);
  if (plan?.kind === 'task-op') return taskOpReply(plan, matches);
  if (plan?.kind === 'reminder') return reminderReply(plan);
  if (plan?.kind === 'timer-op') return timerReply(plan.op);
  if (plan?.kind === 'stopwatch-op') return stopwatchReply(plan.op);
  if (plan?.kind === 'power') return powerReply(plan, matches);
  if (plan?.kind === 'theme') return themeReply(plan.theme);
  if (plan?.kind === 'date') return dateReply();
  if (plan?.kind === 'flirt') return flirtReply(text);
  const until = untilTarget(text);
  const counted = until ? untilReply(until) : null;
  if (counted) return counted;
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
    // Only the embedding model knows these: things to do to the tasks on a list ("cross bread off the shopping list").
    case 'task_done':
    case 'task_undone':
    case 'task_remove':
    case 'task_add':
    case 'task_clear':
      return taskFromIntent(intent, text, matches);
    default:
      break;
  }

  // The engine didn't have a phrase for it. "Time in Kenya", a word that belongs to a card ("any good movies on?"),
  // or a command a card already understands - before giving up.
  if (/\btime\b/i.test(text) && timePlace(text)) return timeNow(matches, text);
  // "Search the web for…", "look up…": DuckDuckGo - its instant answer if it has one, else its search on a tap.
  const searching = explicitSearch(text);
  if (searching) return duckDuckGoReply(text);
  // The command line (Root's search) can often do it once the question is in its own words: "stock price of AAPL" →
  // `stock AAPL`, "news from bbc" → `news bbc`. Each form is tried on the real command parsers; the first that fits is offered.
  for (const candidate of fitToCommand(text)) {
    const fitted = cardCommand(candidate);
    if (fitted) return commandReply(fitted, false);
  }
  // "Where is the 950": where that bus should be by the timetable (and live lateness, if known) - Leaf doesn't track buses.
  const busRoute = busRouteIn(text);
  if (busRoute) return lookupReply('bus_where', 'commute', busWhereLookup(busRoute));
  // A flight number with a flight question ("where is QF72", "is BA 15 late") is about the Flight card without saying so.
  const topic = topicFor(text) ?? (flightCodeIn(text) && /\b(?:where|when|status|landed|landing|arrives?|arriving|departs?|delay|delayed|late|on time)\b/i.test(text) ? 'flight' : null);
  if (topic) return aboutType('topic', topic, text, matches, cardFor(matches)?.type === topic ? cardFor(matches)!.card : null);
  const command = cardCommand(text);
  if (command) return commandReply(command, false);
  // Nothing of Leaf's fits, but it's asking what something is ("who was Ada Lovelace"): that's DuckDuckGo's.
  if (definitionOf(text)) return duckDuckGoReply(text);
  // Allowed to search (Settings): anything it couldn't place is looked up on DuckDuckGo instead, with a warning about the answer.
  if (useAssistantStore.getState().answerAnything) return fromExternal(duckDuckGoReply(text));
  return { ...reply('unknown', REFUSAL, { unresolved: true }), understood: false };
}

/** What sits at the bottom of an answer to something Leaf Assistant was never made for: it isn't the assistant's own, it comes from DuckDuckGo or Wikipedia (Settings → Leaf Assistant → search). */
export const EXTERNAL_NOTE = 'From an external source';

function fromExternal(answer: Reply): Reply {
  return { ...answer, understood: true, source: answer.source ? `${answer.source} · ${EXTERNAL_NOTE.toLowerCase()}` : EXTERNAL_NOTE };
}

/**
 * The item and the list in "add bananas to my shopping list", "i need to buy bread", "put eggs on the list" - for when the embedding
 * model knows it's adding a task but the patterns didn't catch the wording. Null when there's no item to be found.
 */
function taskToAdd(text: string): { item: string; listHint: string } | null {
  const m = /^(?:please\s+)?(?:(?:can|could) you\s+)?(?:add|put|buy|get|remember(?: to)?|note|write down|create|stick|we need|i need(?: to)?(?: buy| get)?|i have to(?: buy| get)?|do not forget|don'?t forget|we are out of|i am out of|i'?m out of)\s+(?:(?:a |the |new )?task\s+)?(.+?)(?:\s+(?:to|on|onto|into|in)\s+(?:my|the|our)?\s*(.+?))?[.!?]*$/i.exec(text.trim());
  const item = m?.[1]?.trim();
  return item ? { item, listHint: m?.[2]?.trim() ?? '' } : null;
}

/** A task intent from the embedding model, turned into the same replies the patterns give: the task is whichever one on a list the question names. */
function taskFromIntent(intent: string, text: string, matches: AssistantMatch[]): Reply {
  if (intent === 'task_clear') return taskOpReply({ kind: 'task-op', op: 'clear-done', text: '', listHint: '' }, matches);
  if (intent === 'task_add') {
    const found = taskToAdd(text);
    return found ? addTask(found.item, found.listHint, matches) : reply('task', 'What should I add? Say it like “add milk to my shopping list”.', { unresolved: true });
  }
  const task = matches.find((m) => m.kind === 'task');
  if (!task) return reply('task', 'Which task? Say its name, like “tick off milk”.', { unresolved: true });
  const op = intent === 'task_done' ? 'done' : intent === 'task_undone' ? 'undone' : 'remove';
  return taskOpReply({ kind: 'task-op', op, text: task.name, listHint: '' }, matches);
}
