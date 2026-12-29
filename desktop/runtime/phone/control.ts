/** What the window can ask of the phone, and what the phone has of your cards. */
import { create } from 'zustand';

import { useAssistantSheet } from '@/assistant/store';
import { isLightTheme } from '@/consts/colors';
import { PageId } from '@/consts/pages';
import { useBackgroundStore } from '@/data/backgroundStore';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { askFor, forgetAnswers, loadActions } from '@/external/answers';
import { forgetGlance } from '@/external/glance';
import { closedFull, pageOf, placeOf } from '@/external/places';
import { remoteData, thisPhone, useRemoteStore, type CardServer } from '@/external/store';
import { newExternalCard } from '@/root/widgets/RemoteWidget';
import { GLANCE_SOURCES } from '@/glance/sources';

import { drawFor } from '../../../site/leaf/made/apps';
import { tour } from '../../../site/leaf/phone/tour';
import type { Mounted, Phone, Showing } from '../bridge';

import { host } from './host';

export const useStage = create<Showing & { wall: string | null }>(() => ({ mode: 'card', view: 'open', kind: null, wall: null }));

const SOURCE = 'runtime';
const PLAYING = 'pack://playground-';
/** Your card on Root. */
export const idOf = (kind: string): string => `card_runtime_${kind}`;
const mine = () => useRootStore.getState().cards.filter((card) => card.id.startsWith('card_runtime_'));

const ask = (card: RootCard) => void askFor(card.id, pageOf(placeOf(card.id)));

/** Your cards as they were set, while the Playground has the phone. */
let aside: RootCard[] = [];

function mount(source: Mounted | null): void {
  const before = useRemoteStore.getState().servers[0];
  // Read now: it's replaced below.
  const wasPlaying = !!before?.url.startsWith(PLAYING);
  const server: CardServer | null = source && {
    id: SOURCE,
    url: source.url,
    name: source.name,
    image: null,
    cards: source.cards,
    on: source.cards.map((info) => info.kind),
    titles: {},
    actions: before?.actions ?? {},
    describedAt: Date.now(),
    ...(source.pack ? { pack: { ...source.pack, folder: SOURCE, phone: thisPhone(), allowed: true, online: true } } : null),
  };
  useRemoteStore.setState({ enabled: true, allowHttp: true, servers: server ? [server] : [] });
  for (const type of ['remote', 'pack'] as const) useRootStore.getState().setWidgetEnabled(type, true);

  // Yours go last on Root: newest, nearest your thumb.
  const others = useRootStore.getState().cards.filter((card) => !card.id.startsWith('card_runtime_'));
  if (source?.aside && !wasPlaying) aside = mine();
  const back = source?.aside ? [] : aside;
  if (!source?.aside) aside = [];
  const known = new Map([...back, ...mine()].map((card) => [card.id, card]));
  const type = source?.pack ? 'pack' : 'remote';
  const cards = (server?.cards ?? []).map((info): RootCard => known.get(idOf(info.kind)) ?? { id: idOf(info.kind), type, collapsed: false, updatedAt: Date.now(), data: newExternalCard(server!, info) });
  for (const [id] of known) if (!cards.some((card) => card.id === id)) forgetAnswers(id);
  useRootStore.setState({ cards: [...others, ...cards.map((card) => ({ ...card, type: type as RootCard['type'] }))] });
  if (!server) return;
  // Asked straight away, with the state they have: that's what a change to your file should look like.
  for (const card of cards) {
    forgetGlance(card.id);
    if (known.has(card.id)) ask(card);
  }
  void loadActions(SOURCE);
}

function show({ mode, view, kind }: Showing): void {
  const was = useStage.getState();
  if (was.view === 'full' && was.kind) closedFull(idOf(was.kind));
  useAssistantSheet.getState().hide();
  tour.home();
  useStage.setState({ mode, view, kind });
  // A card asks only while its page is showing.
  const page = mode === 'leaf' || (view !== 'pinned' && view !== 'glance') ? PageId.Root : PageId.Tiles;
  const off = mode === 'card' ? GLANCE_SOURCES.map((source) => source.id).filter((id) => id !== 'remote') : [];
  useUiStore.setState({ currentPage: page, nearPage: page, settledPage: page, glanceOff: off });
  if (mode !== 'card' || !kind) return;
  useRootStore.setState((state) => ({ cards: state.cards.map((card) => (card.id === idOf(kind) ? { ...card, collapsed: view === 'collapsed' || view === 'half', data: { ...card.data, half: view === 'half' } } : card)) }));
}

export const phone: Phone = {
  mount,
  show,
  look: ({ theme, style, accent, wall, compact, slim }) => {
    useStage.setState({ wall });
    // What Glass frosts is the picture Leaf knows it's drawing.
    useBackgroundStore.setState({ source: wall ? 'photo' : 'none', photoUri: wall });
    useUiStore.setState({ theme, surfaceStyle: style, accent, compactCards: compact, slimPinned: slim });
    if (drawFor(isLightTheme(theme, useUiStore.getState().accentTone))) void useInstalledAppsStore.getState().refresh();
  },
  ask: (words) => void tour.ask(words),
  reset: () => {
    for (const card of mine()) {
      forgetAnswers(card.id);
      forgetGlance(card.id);
      useRootStore.getState().updateCardData(card.id, { settings: {}, labels: {}, ref: undefined });
    }
    mine().forEach(ask);
  },
  refresh: () => {
    for (const card of mine()) forgetGlance(card.id);
    mine().filter((card) => remoteData(card).server).forEach(ask);
  },
};

/** Tells the window what can be said, whenever the cards' phrases change. */
export function tellPhrases(): void {
  const told = () => host().phrases(Object.values(useRemoteStore.getState().servers[0]?.actions ?? {}).flatMap((actions) => actions.map((action) => action.phrases[0])));
  told();
  useRemoteStore.subscribe((now, before) => now.servers[0]?.actions !== before.servers[0]?.actions && told());
}
