import { create } from 'zustand';

import { DEFAULT_ACCENT, type SurfaceStyle, type ThemeId } from '@/consts/colors';
import { useUiStore } from '@/data/uiStore';

import type { Look, Mounted, Phone, PhoneHost, Showing, View } from '../bridge';

import { host, type NewVersion, type UpdateChoices } from './host';
import { notesOn } from './notes';
import { EXAMPLES, filesFor, PICTURE, type Example } from './playground';
import { answer, openRead, openServer, openText, packOf, picture, type Allowed, type Network, type PackProject, type Project } from './project';

/** Where it came from: a server's address, something on this computer, or XML typed here. */
export type From = { type: 'server'; address: string } | { type: 'file'; path: string } | { type: 'xml' };

/** One question and how it went. */
export interface Entry {
  id: number;
  at: number;
  what: string;
  ms: number | null;
  /** Why there's no answer. */
  failed?: string;
  xml?: string;
  /** What Leaf would ignore, and what the code wrote. */
  notes: string[];
  logged: string[];
}

export interface Wall {
  id: string;
  label: string;
  /** Null: the theme's own colour. */
  url: string | null;
}

const at = (path: string) => new URL(path, location.href).href;
export const WALLS: Wall[] = [
  { id: 'jetty', label: 'Website', url: at('media/wall.jpg') },
  ...[['diani-sunrise', 'First light'], ['diani', 'Shallows'], ['diani-afternoon', 'Afternoon tide'], ['mombasa', 'Blue hour']].map(([id, label]) => ({ id, label, url: at(`media/${id}.jpg`) })),
  { id: 'none', label: 'Plain', url: null },
];

interface State {
  from: From | null;
  project: Project | null;
  /** Why the latest of it couldn't be taken. What was there before stays. */
  problem: string | null;
  opening: boolean;
  /** How many times it's been taken in, and when last. */
  revision: number;
  loadedAt: number;
  /** The XML in the editor. */
  xml: string;
  allowed: Allowed;
  network: Network;
  showing: Showing;
  /** The Playground, when that's what the phone has. */
  play: Play | null;
  theme: ThemeId;
  style: SurfaceStyle;
  accent: string;
  wall: string;
  compact: boolean;
  slim: boolean;
  /** A picture of your own behind. */
  own: string | null;
  phrases: string[];
  log: Entry[];
  /** Something is being held over the window. */
  held: boolean;
  newer: NewVersion | null;
  /** updates.ts, as this was built. */
  choices: UpdateChoices | null;
  /** How much of it has downloaded, out of 100. Null: not being got. */
  getting: number | null;
  updateWhy: string | null;
}

export interface Play {
  id: string;
  xml: string;
  project: PackProject | null;
  problem: string | null;
}

const SAVED = 'leaf-runtime';
interface Saved {
  from?: From;
  xml?: string;
  theme?: ThemeId;
  style?: SurfaceStyle;
  accent?: string;
  compact?: boolean;
  slim?: boolean;
  wall?: string;
}
const saved: Saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(SAVED) ?? '{}') as Saved;
  } catch {
    return {};
  }
})();

export const STARTER = `<card version="3" title="Water" icon="droplet" summary="3 of 8 glasses">
  <pinned>
    <text>3 of 8</text>
    <progress value="0.375"/>
  </pinned>
  <collapsed>
    <text>3 of 8 glasses</text>
  </collapsed>
  <half>
    <text style="big">3 of 8</text>
    <text tone="muted">glasses</text>
  </half>
  <expanded>
    <text style="big">3 of 8 glasses</text>
    <progress value="0.375"/>
    <row>
      <button icon="plus" kind="main" action="drink">Add a glass</button>
      <button action="reset">Reset</button>
    </row>
  </expanded>
</card>
`;

export const useRuntime = create<State>()(() => ({
  from: null,
  project: null,
  problem: null,
  opening: false,
  revision: 0,
  loadedAt: 0,
  xml: saved.xml ?? STARTER,
  // Never remembered: allowing is for this time.
  allowed: { code: false, internet: false },
  network: 'normal',
  showing: { mode: 'card', view: 'open', kind: null },
  play: null,
  theme: saved.theme ?? 'dark',
  style: saved.style ?? 'glass',
  accent: saved.accent ?? DEFAULT_ACCENT,
  compact: saved.compact ?? false,
  slim: saved.slim ?? false,
  wall: WALLS.some((one) => one.id === saved.wall) ? saved.wall! : 'jetty',
  own: null,
  phrases: [],
  log: [],
  held: false,
  newer: null,
  choices: null,
  getting: null,
  updateWhy: null,
}));

useRuntime.subscribe(({ from, xml, theme, style, accent, wall, compact, slim }) => localStorage.setItem(SAVED, JSON.stringify({ from: from ?? undefined, xml, theme, style, accent, wall, compact, slim } satisfies Saved)));

const set = useRuntime.setState;
const get = useRuntime.getState;

// ------------------------------------------------------------------ the phone

let phone: Phone | null = null;

/** What the phone has: the Playground's, or yours. */
const current = (): Project | null => {
  const { play, project } = get();
  return play ? play.project : project;
};

function mounted(): Mounted | null {
  const { play, revision } = get();
  const project = current();
  if (!project) return null;
  const { name, cards } = project;
  if (project.type === 'server') return { url: project.url, name, cards, pack: null };
  const { meta, code } = project.pack;
  return { url: `pack://${play ? 'playground' : 'runtime'}-${revision}`, name, cards, aside: !!play, pack: { code, sites: meta.sites, version: meta.version, author: meta.author, about: meta.about } };
}

/** The address of the picture that's chosen. Null: none. */
export const pictureOf = ({ wall, own }: Pick<State, 'wall' | 'own'>): string | null => (wall === 'own' ? own : (WALLS.find((one) => one.id === wall)?.url ?? null));

const look = (): Look => {
  const { theme, style, accent, wall, own, compact, slim } = get();
  return { theme, style, accent, compact, slim, wall: pictureOf({ wall, own }) };
};

let entry = 0;
const keep = (one: Entry) => set(({ log }) => ({ log: [one, ...log.filter((other) => other.id !== one.id)].slice(0, 60) }));

const ASKED: Record<string, string> = { describe: 'Card list', render: 'Card', page: 'Page', more: 'More of a list', options: 'Choices', event: 'Tap', ataglance: 'At a Glance', actions: 'Assistant phrases', run: 'Assistant action', data: 'Stored data' };

export const phoneHost: PhoneHost = {
  async carry(route, request) {
    const { allowed, network } = get();
    const project = current();
    if (!project) throw new Error('There’s nothing open.');
    const path = route?.filter(Boolean).join('/') ?? '';
    const event = 'event' in request && request.event ? ` “${request.event.action}”` : '';
    const one: Entry = { id: (entry += 1), at: Date.now(), what: `${ASKED[request.ask] ?? request.ask}${event} /${path}`, ms: null, notes: [], logged: [] };
    keep(one);
    const started = performance.now();
    const fetches: string[] = [];
    try {
      const xml = await answer(project, route, request, {
        allowed,
        network,
        logged: (lines) => one.logged.push(...lines),
        fetched: (url, status, error) => fetches.push(`${url} → ${error ?? status}`),
      });
      keep({ ...one, ms: performance.now() - started, xml, notes: notesOn(xml, route, request), logged: [...fetches, ...one.logged] });
      return xml;
    } catch (e) {
      const failed = e instanceof Error ? e.message : String(e);
      keep({ ...one, ms: performance.now() - started, failed, logged: [...fetches, ...one.logged] });
      throw new Error(failed);
    }
  },
  picture: async (src) => {
    const { network } = get();
    const project = current();
    return project ? picture(project, src, network) : null;
  },
  ready(it) {
    phone = it;
    it.look(look());
    it.mount(mounted());
    it.show(get().showing);
  },
  phrases: (phrases) => set({ phrases }),
  shown: (view) => set(({ showing }) => ({ showing: { ...showing, view } })),
};

export function show(change: Partial<Showing>): void {
  const showing = { ...get().showing, ...change };
  set({ showing });
  phone?.show(showing);
}

export function dress(change: Partial<Pick<State, 'theme' | 'style' | 'accent' | 'wall' | 'own' | 'compact' | 'slim'>>): void {
  set(change);
  phone?.look(look());
}

// The window's own colours follow it, as they do the theme.
useRuntime.subscribe(({ accent }) => useUiStore.getState().accent !== accent && useUiStore.setState({ accent }));
useUiStore.setState({ accent: get().accent });

export const ask = (words: string): void => phone?.ask(words);
export const reset = (): void => phone?.reset();

export function setNetwork(network: Network): void {
  set({ network });
  phone?.refresh();
}

export function allow(change: Partial<Allowed>): void {
  set(({ allowed }) => ({ allowed: { ...allowed, ...change } }));
  phone?.refresh();
}

// ------------------------------------------------------------------ the Playground

/** How you were seeing your own cards. */
let before_: Showing | null = null;
let sample = '';
/** What's been changed in each example, until Leaf Runtime is closed. */
const edits = new Map<string, string>();

const exampleOf = (id: string): Example => EXAMPLES.find((one) => one.id === id) ?? EXAMPLES[0];

/** The picture the image examples use: one of the backgrounds. */
async function samplePicture(): Promise<string> {
  if (sample) return sample;
  const data = await (await fetch(at('media/diani.jpg'))).blob();
  return (sample = await new Promise<string>((done) => {
    const read = new FileReader();
    read.onload = () => done(String(read.result).split(',')[1]);
    read.readAsDataURL(data);
  }));
}

/** Puts an example's pack on the phone. One that doesn't read says why, and the last one stays. */
function put(example: Example, xml: string, turn: boolean): void {
  const { kind, files } = filesFor(example, xml, EXAMPLES.indexOf(example));
  try {
    const project = packOf(files, { [PICTURE]: sample });
    set(({ revision }) => ({ play: { id: example.id, xml, project, problem: null }, revision: revision + 1 }));
  } catch (e) {
    const problem = e instanceof Error ? e.message.replaceAll(kind, 'card') : String(e);
    set(({ play }) => ({ play: { id: example.id, xml, project: play?.id === example.id ? play.project : null, problem } }));
    if (!turn) return;
  }
  phone?.mount(mounted());
  if (turn) show({ mode: 'card', view: example.view, kind });
}

export async function playWith(id: string): Promise<void> {
  const example = exampleOf(id);
  await samplePicture().catch(() => '');
  if (!get().play) {
    before_ = get().showing;
    set({ log: [], phrases: [] });
  }
  put(example, edits.get(example.id) ?? example.xml, true);
}

export function tinker(xml: string): void {
  const { play } = get();
  if (!play) return;
  edits.set(play.id, xml);
  set({ play: { ...play, xml } });
  clearTimeout(typing);
  typing = setTimeout(() => get().play?.id === play.id && put(exampleOf(play.id), xml, false), 300);
}

export function untinker(): void {
  const { play } = get();
  if (!play) return;
  edits.delete(play.id);
  clearTimeout(typing);
  put(exampleOf(play.id), exampleOf(play.id).xml, false);
}

/** Back to your own, as you had it. */
export function leave(): void {
  if (!get().play) return;
  clearTimeout(typing);
  const was = before_ ?? get().showing;
  before_ = null;
  set({ play: null, log: [], phrases: [] });
  phone?.mount(mounted());
  show(was);
}

// ------------------------------------------------------------------ opening

function take(project: Project): void {
  const { project: before, showing, allowed } = get();
  // The Playground has the phone: it's mounted on the way back.
  const playing = get().play !== null;
  const kind = project.cards.some((card) => card.kind === showing.kind) ? showing.kind : (project.cards[0]?.kind ?? null);
  // What you allowed was for those sites.
  const sites = (one: Project | null) => (one?.type === 'pack' ? one.pack.meta.sites.join() : '');
  const same = before?.name === project.name && sites(before) === sites(project);
  set(({ revision }) => ({ project, problem: null, opening: false, revision: revision + 1, loadedAt: Date.now(), allowed: same ? allowed : { code: false, internet: false } }));
  if (playing) return void (before_ = { ...(before_ ?? showing), kind });
  phone?.mount(mounted());
  show({ kind });
}

/** Another one was asked for while this was on its way. */
let latest = 0;

async function open(from: From): Promise<void> {
  const mine = (latest += 1);
  set({ from, opening: true, problem: null });
  try {
    const project = from.type === 'server' ? await openServer(from.address) : from.type === 'file' ? openRead(await host.read(from.path)) : openText(get().xml);
    if (mine === latest) take(project);
  } catch (e) {
    if (mine === latest) set({ opening: false, problem: e instanceof Error ? e.message : String(e) });
  }
}

/** Something new: nothing from the last one stays. */
function start(from: From): Promise<void> {
  if (get().play) leave();
  set({ project: null, log: [], phrases: [], allowed: { code: false, internet: false } });
  phone?.mount(null);
  void host.watch(from.type === 'file' ? from.path : null);
  return open(from);
}

export const openAddress = (address: string) => address.trim() && start({ type: 'server', address: address.trim() });
export const openPath = (path: string) => start({ type: 'file', path });
export const openEditor = () => start({ type: 'xml' });
export const again = (): void => {
  const { from } = get();
  if (from) void open(from);
};

let typing: ReturnType<typeof setTimeout> | undefined;
export function edit(xml: string): void {
  set({ xml });
  clearTimeout(typing);
  typing = setTimeout(again, 300);
}

export async function pick(folder: boolean): Promise<void> {
  const path = await host.pick(folder).catch((e: unknown) => (set({ problem: String(e) }), null));
  if (path) await openPath(path);
}

/** Gets the newer Leaf Runtime. When it works, this one closes. */
export async function update(): Promise<void> {
  if (get().getting !== null) return;
  set({ getting: 0, updateWhy: null });
  await host.update((getting) => set({ getting })).catch((e: unknown) => set({ getting: null, updateWhy: String(e) }));
}

let begun = false;
/** Once: what it was started with, or what was open last time. */
export async function begin(): Promise<void> {
  if (begun) return;
  begun = true;
  (window as unknown as { runtimeHost: PhoneHost }).runtimeHost = phoneHost;
  host.onChanged(again);
  host.onDropped((path) => void openPath(path), (held) => set({ held }));
  // Nobody asked, so a failure isn't mentioned.
  host.updateChoices().then((choices) => set({ choices }), () => {});
  host.lookForUpdate().then((newer) => set({ newer }), () => {});
  const given = await host.initial().catch(() => null);
  if (given) return void (/^https?:\/\//.test(given) ? openAddress(given) : openPath(given));
  const { from } = saved;
  if (from?.type === 'server') void openAddress(from.address);
  else if (from?.type === 'file') void openPath(from.path);
  else void openEditor();
}

export type { View };
