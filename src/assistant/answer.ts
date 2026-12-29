import { Linking } from 'react-native';

import { fixed } from '@/consts/fixed';
import { PageId } from '@/consts/pages';
import { usePinnedStore } from '@/data/pinnedStore';
import { findSetting } from '@/assistant/rootSettings';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { launchApp } from '@/native/apps';
import { runAsAssistant } from '@/data/requestLog';
import { useRootStore, type RootCard, type WidgetType } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { fitToCommand, planAction, tidy, timePlace, untilTarget, weatherPlace, type Plan } from '@/assistant/actions';
import { buildEntities, cardIdOf, partOf, typeOfWidgetId } from '@/assistant/catalog';
import { assistantUsesDeleted, assistantUsesTempCards, useAssistantStore } from '@/assistant/store';
import { busRouteIn, definitionOf, dictionaryAsk, explicitSearch, flightCodeIn, mathFrom, songQuery, subjectOf, videoQuery } from '@/assistant/specifiers';
import { playMedia } from '@/assistant/playMedia';
import { helpLines } from '@/assistant/suggestions';
import { dictionaryLookup, isNeeds, lookupFor, webLookup, youtubeLookup, youtubeSearchUrl, type Looked, type Lookup, type Needs } from '@/assistant/lookups';
import { addReminder, addTitle, clearDoneTasks, daysUntil, findTask, findTitle, moveTitle, popcornTitles, removeTask, removeTitle, setProgress, setTaskDone, stopwatchAction, stopwatchRunning, timerAction, timerState } from '@/assistant/doers';
import { journeysLookup, placeIn, placeLookup, routeLookup } from '@/transtrack/lookups';
import { nextOf, stepEpisode } from '@/root/widgets/PopcornWidget';
import { remoteActionFor } from '@/external/assistant';
import { topicFor, topicsFor } from '@/assistant/topics';
import { cardSearchQuery, searchCards } from '@/assistant/search';
import { syncEmbedding, understand, type AssistantMatch } from '@/native/assistant';
import { THEME_LABEL } from '@/consts/colors';
import { activateCard, canDeactivate, deactivateCard } from '@/root/cardActivity';
import type { Command } from '@/root/commands';
import { cardTitle, isWidgetEnabled, WIDGETS } from '@/root/registry';
import { askForLocation, useLocationStore } from '@/location/locationStore';
import { labelOf } from '@/root/widgets/dictionary/languages';
import { usePackStore } from '@/root/widgets/dictionary/packs';
import { notePages } from '@/root/widgets/NotesWidget';
import { calendarAnswer, refreshCalendarCache } from '@/root/widgets/calendar/upcoming';
import { todoLists, withNewTask } from '@/root/widgets/TodoWidget';
import { cityFor, describeOffset, offsetMinutes, partsIn, placesNamed } from '@/root/widgets/WorldTimeWidget';
import { GAP } from '@/utils/gap';
import { CommandFailed, neverGotOnline } from '@/utils/offline';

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
  /** It couldn't get online: `then` tries again, and the sheet does that by itself once there's a connection. */
  offline?: boolean;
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
  /** Other cards that answer it too ("anything on today" → Calendar and Reminders): each a reply of its own, shown beneath. */
  also: Reply[];
}

// Regexes built once, not per keystroke.
const RE_TODO_LIST_NAME = /^(?:to[- ]?do|todo|tasks?|list|my list|the list|to[- ]?do list|task list)$/i;
const RE_TIME_WORD = /\btime\b/i;
const RE_PLAYBACK_WORD = /^(?:pause|play|next|previous)$/;
const RE_FLIGHT_QUESTION = /\b(?:where|when|status|landed|landing|arrives?|arriving|departs?|delay|delayed|late|on time)\b/i;
const RE_ENDS_QUESTION = /\?$/;
const RE_OFF_WORDS = /\b(?:off|hide|disable|stop|without|no more|remove|deactivate|don'?t|do not)\b/i;
const RE_ON_WORDS = /\b(?:on|show|enable|start|use|activate|add)\b/i;
const RE_REMINDERS_LIST = /^reminders?$/i;
const RE_REMIND_ME = /^remind me\s+(?!(?:what|when|where|who|which|how)\b)/i;

const REFUSAL =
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
  also: [],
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

const LIST_FILLER = new Set(['list', 'lists', 'the', 'my', 'our', 'a', 'to', 'of', 'and']);
const listWords = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && !LIST_FILLER.has(w));

/**
 * The to-do list a request names. `hint` is where it said ("to my shopping list"): a list whose name is only a word of the task
 * itself ("add work boots to my shopping list", with a Work list) isn't it.
 */
function listNamed(matches: AssistantMatch[], text: string, hint: string): AssistantMatch | undefined {
  const lists = matches.filter((m) => m.kind === 'list');
  if (!hint) return lists[0];
  const said = listWords(hint);
  const shared = (m: AssistantMatch) => listWords(m.name).filter((w) => said.includes(w)).length;
  const inHint = lists.filter((m) => shared(m) > 0).sort((a, b) => shared(b) - shared(a));
  const inTask = listWords(text);
  return inHint[0] ?? lists.find((m) => !listWords(m.name).some((w) => inTask.includes(w)));
}

function findCard(id: string): RootCard | null {
  return useRootStore.getState().cards.find((c) => c.id === id) ?? null;
}

const nameOf = (type: WidgetType) => WIDGETS[type].name;

/** The stand-in for a deleted card whose saved data is being read (Settings → Leaf Assistant → archived cards' data). Never on Root. */
const DELETED_ID = 'deleted-card';

const opener = (card: RootCard, patch?: Record<string, unknown>) =>
  card.id === DELETED_ID
    ? {
        type: card.type,
        source: `From an archived ${nameOf(card.type)} card - delete it in Settings → Cards & data → Card data`,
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
    const kept = useRootStore.getState().archived[type]?.[0]?.data;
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
    source: 'Press go to look online',
    act: { label: `Look up ${lookup.name}`, doneSay: '', auto: true, closes: false, shows: true, run: () => runLookup(type, lookup) },
  });
}

/** The buttons after a lookup: more of it, Keep it as a card, then each place to open. The first is the main one, the rest sit beside it. */
function followUps(type: WidgetType, found: Looked): { then?: Act; more?: Act[] } {
  const acts: Act[] = [];
  const { keep, opens, readMore, show } = found;
  if (readMore) acts.push({ label: 'Read more', doneSay: '', auto: false, closes: false, shows: true, run: async () => ({ ...(await readMore()), ...followUps(type, { ...found, readMore: undefined }) }) });
  if (show) acts.push({ label: show.label, doneSay: 'It’s on your card.', auto: false, closes: true, run: () => {
    show.run();
    useUiStore.getState().setCurrentPage(PageId.Root);
  } });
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
  } catch (e) {
    const again: Act = { label: 'Try again', doneSay: '', auto: false, closes: false, shows: true, run: () => runLookup(type, lookup) };
    if (neverGotOnline(e)) return { say: 'I couldn’t get online.', then: again, offline: true };
    return { say: `I couldn’t look up ${lookup.name}.`, lines: ['The service I asked didn’t answer properly.'], then: again };
  }
}

// ------------------------------------------------------------------ the answers

function transTrackReply(intent: string, lookup: Lookup): Reply {
  return { ...lookupReply(intent, 'transtrack', lookup), lines: ['TransTrack answers this.'], source: 'Press go to ask TransTrack' };
}

/** Trains and buses: TransTrack answers, once its card is on Root (or looking things up without a card is allowed). */
function nextDeparture(question: string): Reply {
  const gate = available('next_departure', 'transtrack', null, { question });
  if ('reply' in gate) return gate.reply;
  const place = placeIn(question);
  return transTrackReply('next_departure', place ? placeLookup(place, question) : journeysLookup(question));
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
    lines: [...left.slice(0, 6).map((i) => (i.at !== undefined ? `${i.text} - ${when(i.at, Date.now())}` : i.text)), ...extra],
    ...opener(card, { list: index }),
  });
}

/** Add a task: to the list the question names, or the one showing. Runs as soon as it's submitted. */
function addTask(text: string, listHint: string, matches: AssistantMatch[]): Reply {
  const listMatch = listNamed(matches, text, listHint);
  // No To do card yet: it holds your own tasks, so it's made for real, with this one on it.
  if (isWidgetEnabled('todo') && !useRootStore.getState().cards.some((c) => c.type === 'todo')) {
    return reply('add_task', `Add “${text}” to a new To do card`, {
      type: 'todo',
      act: { label: 'Add it', doneSay: `Added “${text}” - there’s a To do card on Root now.`, auto: true, closes: false, run: () => {
          // Added empty first: it may bring back the lists a deleted card kept, and the task joins them.
          const id = useRootStore.getState().addCard('todo');
          focus(id, withNewTask((findCard(id)?.data ?? {}) as Parameters<typeof withNewTask>[0], text));
        } },
    });
  }
  const gate = available('add_task', 'todo', listMatch ? findCard(cardIdOf(listMatch.id)) : null);
  if ('reply' in gate) return gate.reply;
  const card = gate.card;
  const data = card.data as Parameters<typeof todoLists>[0];
  const lists = todoLists(data);
  let index = Math.min(Math.max(0, data.list ?? 0), lists.length - 1);
  if (listMatch && findCard(cardIdOf(listMatch.id))?.id === card.id) index = Math.max(0, lists.findIndex((l) => l.id === partOf(listMatch.id)));
  else if (listHint && !RE_TODO_LIST_NAME.test(listHint.trim())) {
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
  // It has an answer of its own to give, not only a card to open.
  if (command.look) return lookupReply('action', command.type, command.look);
  const act: Act = { label: command.title, doneSay: `Done: ${command.title}`, auto, closes: !auto, run: () =>
    runAsAssistant([command.type], async () => {
      try {
        await command.run();
      } catch (e) {
        if (!(e instanceof CommandFailed)) throw e;
        return { say: `${e.message}.`, then: { ...act, label: 'Try again' } };
      }
      // The sheet closes onto whichever page it was opened from: go to the card it brought up.
      if (!auto && useRootStore.getState().focusCardId) useUiStore.getState().setCurrentPage(PageId.Root);
    }) };
  return reply('action', command.title, { lines: [command.sub], type: command.type, source: `With your ${nameOf(command.type)} card`, act });
}

let parseCardCommand: ((input: string) => Command | null) | null = null;

function cardCommand(text: string): Command | null {
  try {
    // Loaded when first needed: commands.ts imports this file, so a top-level import would be a cycle.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    parseCardCommand ??= (require('@/root/commands') as { parseCardCommand: (input: string) => Command | null }).parseCardCommand;
    return parseCardCommand(text);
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
  for (const kind of ['card', 'list', 'note', 'place', 'widget']) {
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
      const ep = (t: PopcornTitle) => (t.progress ? `${GAP}S${t.progress.season} E${t.progress.episode}` : '');
      return reply(intent, watching.length ? `Watching ${watching[0].name}${ep(watching[0])}` : `${later.length} on your watchlist`, {
        lines: [...watching.slice(1, 4).map((t) => `${t.name}${ep(t)}`), ...(later.length && watching.length ? [`Watchlist: ${later.slice(0, 3).map((t) => t.name).join(', ')}${later.length > 3 ? `, +${later.length - 3}` : ''}`] : later.slice(0, 4).map((t) => t.name))],
        ...base,
      });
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
    case 'calendar': {
      const { hiddenCalendarIds, hideAllDay } = data as { hiddenCalendarIds?: string[]; hideAllDay?: boolean };
      // Read from the phone's calendars (on-device); the reply is built again when they arrive.
      void refreshCalendarCache(hiddenCalendarIds ?? [], !!hideAllDay);
      const found = calendarAnswer(now);
      if (!found) break;
      return reply(intent, found.say, { lines: found.lines, ...base });
    }
    case 'gps': {
      const { fix } = useLocationStore.getState();
      if (!fix) return reply(intent, 'I don’t have your location yet.', { lines: ['Open the GPS card, or allow location for Leaf.'], ...base, act: preciseAct() });
      const rough = fix.accuracy != null && fix.accuracy > 150;
      return reply(intent, def.summary(card), { lines: fix.accuracy != null ? [`Accurate to about ${Math.round(fix.accuracy)} m${rough ? ' - that’s only approximate' : ''}`] : [], ...base, act: rough ? preciseAct() : null });
    }
    // What a server or another app writes isn't the assistant's to repeat: it only finds the card.
    case 'remote':
    case 'app':
      return reply(intent, `${title} ${card.type === 'app' ? 'comes from another app' : 'is a remote card'}. Open it to see what it says.`, base);
    default:
      break;
  }
  return reply(intent, `${title}${GAP}${def.summary(card)}`, base);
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
  if (type === 'transtrack') return nextDeparture(question);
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
      return reply('popcorn', `${name} has no season ${season} episode ${episode}.`, { lines: [saved.seasons.map((n, i) => `Season ${i + 1}: ${n} episodes`).slice(0, 6).join(GAP)], ...base });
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
  const gate = isWidgetEnabled('todo') ? null : available('reminder', 'todo');
  if (gate && 'reply' in gate) return gate.reply;
  const when = whenWords(plan.at, Date.now());
  return doing('reminder', `Remind you to ${plan.text.charAt(0).toLowerCase()}${plan.text.slice(1)}`, { label: 'Set the reminder', doneSay: `Reminder set for ${when}`, auto: true, closes: false, run: () => addReminder(plan.text, plan.at) }, { lines: [when], type: 'todo', source: 'On your To do card, Reminders page' });
}

function taskOpReply(plan: Extract<Plan, { kind: 'task-op' }>, matches: AssistantMatch[]): Reply {
  const listMatch = listNamed(matches, plan.text, plan.listHint);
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
    if (only === null && plan.listHint && !RE_TODO_LIST_NAME.test(plan.listHint.trim())) {
      return reply('task', `I can’t find a list called “${plan.listHint.trim()}”.`, { lines: [`Your lists: ${lists.map((l, i) => l.name.trim() || `List ${i + 1}`).join(', ')}`], unresolved: true, ...base });
    }
    const at = only ?? showing;
    const count = lists[at].items.filter((i) => i.done).length;
    if (count === 0) return reply('task', `Nothing ticked off on ${nameOfList(at)}.`, base);
    return doing('task', `Clear ${count} done task${count === 1 ? '' : 's'} from ${nameOfList(at)}`, { label: 'Clear them', doneSay: `Cleared ${count} from ${nameOfList(at)}.`, auto: true, closes: false, run: () => clearDoneTasks(card.id, at) }, base);
  }

  const wantDone = plan.op === 'undone' ? 'done' : 'open';
  // A list's name that was only a word of the task ("tick off work boots") doesn't rule out the other lists.
  const hit = findTask(lists, plan.text, wantDone, showing, only) ?? (only !== null && !plan.listHint ? findTask(lists, plan.text, wantDone, showing, null) : null);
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

const SETTINGS_SOURCE = 'Settings → Root';

/** A switch under Settings → Root, turned on or off. */
function settingReply(setting: ReturnType<typeof findSetting>, on: boolean): Reply {
  if (!setting) return reply('setting', 'I couldn’t find that setting under Settings → Root.', { unresolved: true });
  const word = on ? 'on' : 'off';
  if (setting.get() === on) return reply('setting', `${setting.label} is already ${word}.`, { source: SETTINGS_SOURCE });
  return doing('setting', `Turn ${word} “${setting.label}”`, { label: `Turn ${word}`, doneSay: `${setting.label} is ${word}.`, auto: true, closes: false, run: () => setting.set(on) }, { source: SETTINGS_SOURCE });
}

function foldReply(collapsed: boolean): Reply {
  const cards = useRootStore.getState().cards;
  if (cards.length === 0) return reply('fold', 'There are no cards on Root.');
  if (cards.every((c) => c.collapsed === collapsed)) return reply('fold', `Every card is already ${collapsed ? 'folded shut' : 'open'}.`);
  return doing('fold', collapsed ? 'Fold every card shut' : 'Open every card', { label: collapsed ? 'Fold them' : 'Open them', doneSay: collapsed ? 'Cards folded.' : 'Cards open.', auto: true, closes: false, run: () => useRootStore.getState().setAllCollapsed(collapsed) });
}

function pinReply(plan: Extract<Plan, { kind: 'pin' }>, matches: AssistantMatch[]): Reply {
  const target = cardFor(matches) ?? (topicFor(plan.target) ? { type: topicFor(plan.target) as WidgetType, card: null } : null);
  const card = target?.card ?? (target ? useRootStore.getState().cards.find((c) => c.type === target.type) ?? null : null);
  if (!target || !card) return reply('pin', target ? `You haven’t added a ${nameOf(target.type)} card yet.` : `I couldn’t find a card called “${plan.target}”.`, { unresolved: true, ...(target ? { type: target.type } : {}) });
  const pin = { kind: 'card', cardId: card.id } as const;
  const pinned = usePinnedStore.getState().items.some((i) => i.kind === 'card' && i.cardId === card.id);
  const title = cardTitle(card);
  if (plan.pin === pinned) return reply('pin', `${title} is already ${pinned ? 'pinned' : 'not pinned'}.`, { type: card.type });
  return doing('pin', plan.pin ? `Pin ${title} to Tiles` : `Unpin ${title}`, { label: plan.pin ? 'Pin it' : 'Unpin it', doneSay: plan.pin ? `${title} pinned.` : `${title} unpinned.`, auto: true, closes: false, run: () => (plan.pin ? usePinnedStore.getState().pin(pin) : usePinnedStore.getState().unpinTarget(pin)) }, { type: card.type });
}

function pageReply(page: 'root' | 'tiles' | 'drawer'): Reply {
  const id = page === 'root' ? PageId.Root : page === 'drawer' ? PageId.Drawer : PageId.Tiles;
  const name = page === 'root' ? 'Root' : page === 'drawer' ? 'the Drawer' : 'Tiles';
  return reply('page', `Going to ${name}`, { act: { label: `Go to ${name}`, doneSay: '', auto: true, closes: true, run: () => useUiStore.getState().setCurrentPage(id) } });
}

/** A new, named list on the To do card (the card is added if there isn't one). */
function listAddReply(name: string): Reply {
  const gate = isWidgetEnabled('todo') ? null : available('list', 'todo');
  if (gate && 'reply' in gate) return gate.reply;
  return doing('list', `Make a list called “${name}”`, {
    label: 'Make it',
    doneSay: `Made “${name}” - it’s on your To do card.`,
    auto: true,
    closes: false,
    run: () => {
      // Added empty when there's none: it may bring back the lists a deleted card kept, and this one joins them.
      const card = useRootStore.getState().cards.find((c) => c.type === 'todo') ?? findCard(useRootStore.getState().addCard('todo'));
      const list = { id: `l_${Date.now()}`, name, items: [] };
      if (!card) return;
      const lists = todoLists(card.data as Parameters<typeof todoLists>[0]);
      const blank = lists.length === 1 && !lists[0].name.trim() && lists[0].items.length === 0;
      focus(card.id, { lists: blank ? [list] : [...lists, list], list: blank ? 0 : lists.length, items: undefined });
    },
  }, { type: 'todo' });
}

function themeReply(theme: 'light' | 'dark' | 'focus' | 'sun'): Reply {
  const label = THEME_LABEL[theme];
  if (fixed.on) return reply('theme', 'Change the theme on your phone. This one follows it.');
  if (useUiStore.getState().theme === theme) return reply('theme', `Already using the ${label} theme.`);
  return doing('theme', `Switch to the ${label} theme`, { label: `Use ${label}`, doneSay: `Now using the ${label} theme.`, auto: true, closes: false, run: () => useUiStore.getState().setTheme(theme) });
}

/** Turn a card on or off (Leaf's Cards switches, or a card's own Turn on), or add one. */
function powerReply(plan: Extract<Plan, { kind: 'power' }>, matches: AssistantMatch[]): Reply {
  const type = plan.type ?? cardFor(matches)?.type ?? topicFor(plan.target);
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
  const lines = helpLines();
  return reply('help', 'I work with your cards. Try:', { lines, source: 'Nothing leaves your phone' });
}

/**
 * What a question that couldn't be resolved is offered instead: to look up exactly what was asked about ("what is the internet" →
 * "Look up “internet”"), on a tap - it goes online only then. Anything that already has its own button keeps it.
 */
export function ask(question: string): Reply | null {
  const answer = withOthers(question, answerFor(question));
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

/** The other intents the model thought likely for the question being answered (set by [answerFor], read by [withOthers]). */
let currentAlternatives: { intent: string; probability: number }[] = [];

/** The card kind a model class asks about ("topic_news" → news), if it is one. */
const TOPIC_CLASS: Record<string, WidgetType> = {
  topic_news: 'news', topic_stocks: 'stocks', topic_sports: 'sports', topic_calendar: 'calendar', topic_popcorn: 'popcorn', topic_countdown: 'countdown',
  topic_screentime: 'screentime', topic_notes: 'notes', topic_flight: 'flight', topic_gps: 'gps', topic_converter: 'converter', topic_reminders: 'todo',
  topic_dictionary: 'dictionary', topic_excuse: 'no',
  weather: 'weather', traffic: 'traffic', media: 'media', next_departure: 'transtrack', read_list: 'todo', time_now: 'worldtime',
};

/** The most other cards shown under an answer. */
const MAX_ALSO = 3;

/**
 * When more than one card could answer ("what's happening today" - Calendar, To do, News), the answer is joined by the
 * others, each read from its own card. Only for questions that are about a topic (not things to do, not a card named
 * outright), and only from cards that are on Root with something to say.
 */
function withOthers(question: string, answer: Reply | null): Reply | null {
  if (!answer || !answer.understood || answer.unresolved || answer.act || answer.autoJump) return answer;
  if (!['topic', 'ask_card', 'read_list', 'weather', 'traffic', 'media'].includes(answer.intent)) return answer;
  const have = new Set<WidgetType>();
  if (answer.type) have.add(answer.type);
  const also: Reply[] = [];
  // The model's runners-up count as much as words in the question: "how is my day looking" may be Calendar, To do and Weather.
  const candidates = [...currentAlternatives.flatMap((a) => (TOPIC_CLASS[a.intent] ? [{ type: TOPIC_CLASS[a.intent] }] : [])), ...topicsFor(question)];
  for (const { type } of candidates) {
    if (have.has(type) || also.length >= MAX_ALSO) continue;
    have.add(type);
    const card = useRootStore.getState().cards.find((c) => c.type === type && !c.deactivated);
    if (!card || !isWidgetEnabled(type)) continue;
    const other = aboutType('topic', type, question, [], card);
    if (other.unresolved || !other.understood || other.act || other.say === answer.say) continue;
    also.push({ ...other, also: [] });
  }
  return also.length > 0 ? { ...answer, also } : answer;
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
  // Searching the cards, and the command line's own syntax ("convert 5m to cm", "stock AAPL"), are asked for outright:
  // they go first, so the assistant can do whatever Root's search bar can.
  const searching = cardSearchQuery(text);
  if (searching) return searchReply(searching);
  if (COMMAND_FORM.test(text) && !RE_ENDS_QUESTION.test(text)) {
    const typed = cardCommand(text);
    if (typed) return commandReply(typed, false);
  }
  // A phrase a server listed, or the same thing in other words: more exact than anything the engine could make of it.
  const remote = remoteReply(text, false);
  if (remote) return remote;
  const answer = answerFromModel(text);
  if (answer && answer.understood && !answer.unresolved) return answer;
  // Not something the assistant could place: the command line may still know it.
  const command = cardCommand(text);
  if (command) return commandReply(command, false);
  // Nor that: something close to a server's phrase is worth asking about.
  return remoteReply(text, true) ?? answer;
}

/** An external card's action. `close`: only like one of its phrases, so it asks and never runs by itself. It says whose it is before it runs, and what comes back is shown as its words. */
function remoteReply(text: string, close: boolean): Reply | null {
  const found = remoteActionFor(text, close ? ['close'] : ['exact', 'variation']);
  if (!found) return null;
  const { action, from, said, run } = found;
  const waits = close || action.confirm !== null;
  return reply('remote_action', action.confirm ?? (close ? `Did you mean “${said}”?` : action.label), {
    lines: close && action.confirm ? [`I took that as “${said}”.`] : [],
    type: 'remote',
    source: waits ? `Asks ${from} when you tap` : `Press go to ask ${from}`,
    act: {
      label: action.label,
      doneSay: '',
      auto: !waits,
      closes: false,
      shows: true,
      run: async () => {
        try {
          const { say, lines } = await run();
          return { say, lines: [...lines, `From ${from}`] };
        } catch (e) {
          return { say: 'That didn’t go through.', lines: [e instanceof Error ? e.message : `Couldn’t reach ${from}.`] };
        }
      },
    },
  });
}

/** The command line's own forms - things only it spoke until now - that are never a question: a keyword, then what it's about. */
const COMMAND_FORM =
  /^(?:(?:convert|calc|calculator|stock|stocks|ticker|google|youtube|yt|note|pocket|todo|wiki|wikipedia|tavily|websearch|ddg|duck|duckduckgo|flight|track|check\s*-?\s*in|checkin|news|headlines|movie|film|popcorn|scores?|sports?|stopwatch|sw|screen\s?time)\b|=|\$\s*[a-z]|[\d(][\d\s.+\-*/x×÷%()]*\s*[a-z]*\s+(?:to|in|into)\s)/i;

/** Cards matching a search, one reply each (the best leads), every one a way to go and look. */
function searchReply(q: string): Reply {
  const hits = searchCards(q);
  if (hits.length === 0) return reply('search', `Nothing on your cards mentions “${q}”.`, { type: null, source: 'Searched what’s on your Root cards, on this phone' });
  const one = (hit: (typeof hits)[number]): Reply =>
    reply('search', `${cardTitle(hit.card)}${hit.where && hit.where !== cardTitle(hit.card) ? `${GAP}${hit.where}` : ''}`, {
      lines: [hit.snippet],
      ...opener(hit.card),
    });
  const [first, ...rest] = hits.map(one);
  return {
    ...first,
    say: hits.length === 1 ? `1 card mentions “${q}”: ${first.say}` : `${hits.length} cards mention “${q}”. Best: ${first.say}`,
    source: 'Searched what’s on your Root cards, on this phone',
    also: rest,
  };
}

/** The assistant's own reading of a question (patterns first, then the engine). Null when the engine isn't there. */
function answerFromModel(text: string): Reply | null {
  // The optional embedding model is loaded (or dropped) to match its setting.
  syncEmbedding(useAssistantStore.getState().embedding);
  const understood = understand(text, buildEntities());
  if (!understood) return null;
  const { intent, matches } = understood;
  currentAlternatives = understood.alternatives ?? [];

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
  if (plan?.kind === 'power') {
    // "turn off compact cards" is a Root setting, not a card.
    const setting = !cardFor(matches) && !topicFor(plan.target) ? findSetting(plan.target) : null;
    return setting && plan.op !== 'add' ? settingReply(setting, plan.op === 'on') : powerReply(plan, matches);
  }
  if (plan?.kind === 'setting') return settingReply(findSetting(plan.target), plan.on);
  if (plan?.kind === 'fold') return foldReply(plan.collapsed);
  if (plan?.kind === 'pin') return pinReply(plan, matches);
  if (plan?.kind === 'page') return pageReply(plan.page);
  if (plan?.kind === 'list-add') return listAddReply(plan.name);
  if (plan?.kind === 'theme') return themeReply(plan.theme);
  if (plan?.kind === 'date') return dateReply();
  if (plan?.kind === 'flirt') return flirtReply(text);
  // A reminder with no time (or a day it can't read): said so, rather than answered as a question about your lists.
  if (!plan && RE_REMIND_ME.test(tidy(text))) return hint('reminder_add', 'When should I remind you?', 'remind me to call mum at 5pm');
  // "Play thriller by michael jackson": whichever music app Android picks (or the user chooses) plays the best match.
  const song = songQuery(text);
  if (song) return songReply(song);
  // A word in a downloaded language is the Dictionary card's, however the rest of the sentence reads ("say thank you in Swahili" is not thanks).
  const inLanguage = dictionaryAsk(text);
  if (inLanguage && (inLanguage.language || inLanguage.wotd)) return dictionaryReply(inLanguage.word, inLanguage.language);
  const until = untilTarget(text);
  const counted = until ? untilReply(until) : null;
  if (counted) return counted;
  if (plan?.kind === 'command') {
    const command = cardCommand(plan.command);
    if (command) return commandReply(command, plan.auto);
    if (RE_PLAYBACK_WORD.test(plan.command)) return reply('action', 'Nothing is playing right now.', { type: 'media' });
  }

  switch (intent) {
    case 'next_departure':
      return nextDeparture(text);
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
      // The rest of the model's classes: a card's subject, or a thing to do the patterns didn't catch.
      if (TOPIC_CLASS[intent] || MODEL_ACTIONS.has(intent)) {
        const done = fromModel(intent, text, matches);
        if (done) return done;
      }
      break;
  }

  // The engine didn't have a phrase for it. "Time in Kenya", a word that belongs to a card ("any good movies on?"),
  // or a command a card already understands - before giving up.
  if (RE_TIME_WORD.test(text) && timePlace(text)) return timeNow(matches, text);
  // A word in a downloaded language ("hot in Swahili", "word of the day"): the Dictionary card's, answered offline.
  // (Already asked above: same text, same answer.)
  if (inLanguage) return dictionaryReply(inLanguage.word, inLanguage.language);
  // YouTube: "videos about sourdough", "play lofi on youtube" - searched with the YouTube card's key, or opened on YouTube's own search.
  const video = videoQuery(text);
  if (video) return youtubeReply(video);
  // "Search the web for…", "look up…": DuckDuckGo - its instant answer if it has one, else its search on a tap.
  const searching = explicitSearch(text);
  if (searching) return duckDuckGoReply(text);
  // The command line (Root's search) can often do it once the question is in its own words: "stock price of AAPL" →
  // `stock AAPL`, "news from bbc" → `news bbc`. Each form is tried on the real command parsers; the first that fits is offered.
  for (const candidate of fitToCommand(text)) {
    const fitted = cardCommand(candidate);
    if (fitted) return commandReply(fitted, false);
  }
  // A sum the plan's patterns don't know: "20 percent off 150", "1,000 + 5".
  const sum = mathFrom(text);
  const worked = sum ? cardCommand(`= ${sum}`) : null;
  if (worked) return commandReply(worked, false);
  // "Where is the 950": where that bus should be by the timetable (and live lateness, if known) - TransTrack knows.
  const busRoute = busRouteIn(text);
  if (busRoute) return transTrackReply('bus_where', routeLookup(busRoute));
  // A flight number with a flight question ("where is QF72", "is BA 15 late") is about the Flight card without saying so.
  const topic = topicFor(text) ?? topicsFor(text).find((t) => useRootStore.getState().cards.some((c) => c.type === t.type))?.type ?? (flightCodeIn(text) && RE_FLIGHT_QUESTION.test(text) ? 'flight' : null);
  if (topic) return aboutType('topic', topic, text, matches, cardFor(matches)?.type === topic ? cardFor(matches)!.card : null);
  const command = cardCommand(text);
  if (command) return commandReply(command, false);
  // Nothing of Leaf's fits, but it's asking what something is ("who was Ada Lovelace"): that's DuckDuckGo's.
  if (definitionOf(text)) return duckDuckGoReply(text);
  // Allowed to search (Settings): anything it couldn't place is looked up on DuckDuckGo instead, with a warning about the answer.
  if (useAssistantStore.getState().answerAnything) return fromExternal(duckDuckGoReply(text));
  return { ...reply('unknown', REFUSAL, { unresolved: true }), understood: false };
}

/** Plays a song in a music app (the app does the searching; Leaf only asks for it to be played). Doesn't bring up the Media card. */
function songReply(query: string): Reply {
  return doing('song', `Play “${query}”`, { label: 'Play song here', doneSay: `Playing “${query}”.`, auto: true, closes: true, run: () => void playMedia(query) }, { lines: ['Your music app finds the best match and starts it.'], source: 'Opens your music app' });
}

/** A Dictionary question: answered from a downloaded pack, offline. Not downloaded yet: it says so, with a button to the card. */
function dictionaryReply(word: string | null, asked: string | null): Reply {
  const gate = available('dictionary', 'dictionary');
  // Switched off: said so. With no card: the lookup needs none (it reads the downloaded packs), so only the switch matters.
  if ('reply' in gate && !isWidgetEnabled('dictionary')) return gate.reply;
  const packs = usePackStore.getState().packs.map((p) => p.language);
  const language = asked ?? packs[0] ?? null;
  const addCard = () => {
    const card = useRootStore.getState().cards.find((c) => c.type === 'dictionary');
    focus(card ? card.id : useRootStore.getState().addCard('dictionary', language ? { lang: language } : {}));
  };
  if (!language || !packs.includes(language)) {
    return reply('dictionary', language ? `${labelOf(language)} isn’t downloaded yet.` : 'No dictionary is downloaded yet.', {
      lines: ['Download it in the Dictionary card - it then works completely offline.'],
      type: 'dictionary',
      act: { label: 'Open the Dictionary card', doneSay: 'Opened.', auto: false, closes: true, run: addCard },
    });
  }
  const lookup = dictionaryLookup(language, word);
  return reply('dictionary', `Looking up ${lookup.name}`, {
    lines: ['From your downloaded dictionary.'],
    type: 'dictionary',
    source: 'Offline - nothing goes online',
    act: { label: `Look up ${lookup.name}`, doneSay: '', auto: true, closes: false, shows: true, run: () => runLookup('dictionary', lookup) },
  });
}

/** A YouTube search: read out from the card's key when it has one, else a button to YouTube's own results. */
function youtubeReply(query: string): Reply {
  const gate = isWidgetEnabled('youtube') ? null : available('youtube', 'youtube');
  if (gate && 'reply' in gate) return gate.reply;
  const lookup = youtubeLookup(query);
  if (lookup) return { ...lookupReply('youtube', 'youtube', lookup), source: 'Press go to search YouTube with your YouTube card’s key' };
  const url = youtubeSearchUrl(query);
  return reply('youtube', `Search YouTube for “${query}”`, {
    type: 'youtube',
    lines: ['Add a YouTube key under Settings → Cards & data → Connections and I can list the videos here.'],
    source: 'Opens YouTube',
    act: { label: 'Search YouTube', doneSay: 'Opened YouTube.', auto: false, closes: true, run: () => void Linking.openURL(url) },
  });
}

/** What sits at the bottom of an answer to something Leaf Assistant was never made for: it isn't the assistant's own, it comes from DuckDuckGo or Wikipedia (Settings → Leaf Assistant → search). */
const EXTERNAL_NOTE = 'From an external source';

function fromExternal(answer: Reply): Reply {
  return { ...answer, understood: true, source: answer.source ? `${answer.source}${GAP}${EXTERNAL_NOTE.toLowerCase()}` : EXTERNAL_NOTE };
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

const MODEL_ACTIONS = new Set([
  'reminder_add', 'timer_set', 'timer_op', 'stopwatch_op', 'note_add', 'theme_set', 'setting_set', 'cards_fold', 'card_pin', 'go_page',
  'list_add', 'card_power', 'media_control', 'popcorn_op', 'youtube_search', 'web_search', 'define', 'calculate', 'date_now',
]);

/** A short hint for something to do that the model recognised but whose details (a time, a name) the words didn't give. */
const hint = (intent: string, say: string, example: string) => reply(intent, say, { lines: [`Try “${example}”.`], unresolved: true });

/** The `on`/`off` meant by a request's words. Null when it doesn't say. */
function wantsOn(text: string): boolean | null {
  if (RE_OFF_WORDS.test(text)) return false;
  if (RE_ON_WORDS.test(text)) return true;
  return null;
}

/**
 * What the embedding model recognised beyond the patterns: a card's subject ("how's the market" → Stocks), or something to do
 * ("give me ten minutes on the clock") - its details are pulled out of the words here, never guessed. Null when it can't be answered.
 */
function fromModel(intent: string, text: string, matches: AssistantMatch[]): Reply | null {
  const topic = TOPIC_CLASS[intent];
  if (intent === 'topic_dictionary') {
    // "How do you say thank you in Swahili", "word of the day": a downloaded pack, offline. Without a word it opens the card.
    const asked = dictionaryAsk(text);
    return dictionaryReply(asked?.word ?? null, asked?.language ?? null);
  }
  if (intent === 'topic_excuse') {
    // The No card's own command: a fresh way to say no.
    const command = cardCommand('give me a no');
    return command ? commandReply(command, true) : aboutType('topic', 'no', text, matches, null);
  }
  if (topic && intent.startsWith('topic_')) {
    // Reminders live on To do's Reminders page.
    if (intent === 'topic_reminders') {
      const todo = useRootStore.getState().cards.find((c) => c.type === 'todo');
      const lists = todo ? todoLists(todo.data as Parameters<typeof todoLists>[0]) : [];
      const at = lists.findIndex((l) => RE_REMINDERS_LIST.test(l.name.trim()));
      if (todo && at >= 0) return readList([{ kind: 'list', id: `${todo.id}|${lists[at].id}`, name: lists[at].name, score: 1 }]);
    }
    return aboutType('topic', topic, text, matches, cardFor(matches)?.type === topic ? cardFor(matches)!.card : null);
  }
  const lower = text.toLowerCase();
  switch (intent) {
    case 'reminder_add': {
      const plan = planAction(`remind me ${text.replace(/^.*?\b(?:remind me|reminder)\b\s*/i, '')}`);
      if (plan?.kind === 'reminder') return reminderReply(plan);
      return hint(intent, 'When should I remind you?', 'remind me to call mum at 5pm');
    }
    case 'timer_set': {
      const m = /(\d+(?:\.\d+)?|half an?|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/i.exec(text);
      if (m) {
        const command = cardCommand(`timer ${m[1]} ${m[2]}`);
        if (command) return commandReply(command, true);
      }
      return hint(intent, 'For how long?', 'set a timer for 10 minutes');
    }
    case 'timer_op':
      return timerReply(/\b(?:pause|hold|freeze)\b/.test(lower) ? 'pause' : /\b(?:resume|continue|unpause|restart)\b/.test(lower) ? 'resume' : 'reset');
    case 'stopwatch_op': {
      if (/\blap\b/.test(lower)) return stopwatchReply('lap');
      if (/\b(?:reset|clear|zero)\b/.test(lower)) return stopwatchReply('reset');
      if (/\b(?:stop|pause|halt)\b/.test(lower)) return stopwatchReply('stop');
      const command = cardCommand('stopwatch');
      return command ? commandReply(command, true) : null;
    }
    case 'note_add': {
      const m = /\bnotes?\b[:,]?\s*(?:to self|that|saying|of)?\s*[:,]?\s*(.+)$/i.exec(text) ?? /^(?:please\s+)?(?:write|jot|put|save|remember)(?:\s+down)?\s+(?:that\s+)?(.+?)(?:\s+(?:in|into|to)\s+(?:my\s+)?notes?)?$/i.exec(text);
      const body = m?.[1]?.trim();
      const command = body ? cardCommand(`note ${body}`) : null;
      return command ? commandReply(command, true) : hint(intent, 'What should the note say?', 'take a note that the bins go out on Tuesday');
    }
    case 'theme_set': {
      const m = /\b(light|dark|focus|sun)\b/i.exec(text);
      return m ? themeReply(m[1].toLowerCase() as 'light' | 'dark' | 'focus' | 'sun') : hint(intent, 'Which theme?', 'switch to the dark theme');
    }
    case 'setting_set': {
      const setting = findSetting(text);
      if (!setting) return hint(intent, 'Which setting?', 'turn on compact cards');
      const bigger = /\b(?:bigger|larger|roomy|spacious|normal|full size)\b/.test(lower) && setting.id === 'compactCards';
      const on = bigger ? false : wantsOn(text);
      return on === null ? hint(intent, `Turn “${setting.label}” on or off?`, `turn off ${setting.label.toLowerCase()}`) : settingReply(setting, on);
    }
    case 'cards_fold':
      return foldReply(/\b(?:collapse|fold|close|shrink|minimi[sz]e|small)\b/.test(lower));
    case 'card_pin': {
      const pin = !/\b(?:unpin|remove|take|off|get rid)\b/.test(lower);
      return pinReply({ kind: 'pin', pin, target: text.replace(/\b(?:un)?pin\b/gi, '') }, matches);
    }
    case 'go_page': {
      const page = /\b(?:drawer|apps)\b/.test(lower) ? 'drawer' : /\broot\b/.test(lower) ? 'root' : /\b(?:tiles|home)\b/.test(lower) ? 'tiles' : null;
      return page ? pageReply(page) : null;
    }
    case 'list_add': {
      const m = /\blist\s+(?:called|named|for|about|:)?\s*(.+)$/i.exec(text) ?? /\b(?:called|named|for)\s+(.+?)(?:\s+list)?$/i.exec(text);
      const name = m?.[1]?.replace(/\s+list$/i, '').trim();
      return name ? listAddReply(name.charAt(0).toUpperCase() + name.slice(1)) : hint(intent, 'What should the list be called?', 'make a new list called Holiday');
    }
    case 'card_power': {
      const adding = /\b(?:add|create|make|new|get me|i want|put)\b/.test(lower) && /\bcard\b/.test(lower);
      const on = wantsOn(text);
      const op = adding ? 'add' : on === false ? 'off' : 'on';
      return powerReply({ kind: 'power', op, target: text }, matches);
    }
    case 'media_control': {
      const verb = /\b(?:skip|next)\b/.test(lower) ? 'next' : /\b(?:previous|back|last|replay|restart)\b/.test(lower) ? 'previous' : /\b(?:pause|stop|hold)\b/.test(lower) ? 'pause' : 'play';
      const command = cardCommand(verb);
      return command ? commandReply(command, true) : reply('action', 'Nothing is playing right now.', { type: 'media' });
    }
    case 'popcorn_op':
      return hint(intent, 'Which show, and what about it?', 'next episode of Severance');
    case 'youtube_search': {
      const query = videoQuery(text) ?? subjectOf(text);
      return query ? youtubeReply(query) : null;
    }
    case 'web_search':
    case 'define':
      return duckDuckGoReply(text);
    case 'date_now':
      return dateReply();
    case 'calculate': {
      const sum = mathFrom(text);
      const command = sum ? cardCommand(`= ${sum}`) : null;
      return command ? commandReply(command, false) : hint(intent, 'What should I work out?', 'what is 15 percent of 80');
    }
    default:
      return null;
  }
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
