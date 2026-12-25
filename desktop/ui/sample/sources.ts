import type { DeskCard, DeskCardQuestion, DeskKitExtra, DeskSource } from '@/desk/format';
import { parseDescription } from '@/external/format';

import { badge, button, card, Cards, image, item, list, option, page, row, setting, slider, stat, text } from '../../../tools/card-kits/leafcards';

/** Made-up places for cards to come from, made with the kit real ones use: a server and an app. */

const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqPlfDwAELAIFQm2v1QAAAABJRU5ErkJggg==';

const parcels = new Cards('Home server').card(
  'parcels',
  {
    title: 'Parcels',
    icon: 'package',
    half: true,
    settings: [setting.choice('show', 'Show', { all: 'Everything', coming: 'On the way' }, 'all')],
    pages: { parcel: ({ action }, id) => page({ title: `Parcel ${id}`, ...(action === 'leave' ? { go: 'back', message: 'They know' } : null) }, text('Left Kewdale at 9:14'), button('Tell them where to leave it', 'leave', { confirm: 'Yes, by the door' })) },
  },
  ({ action, state, settings }) => {
    const seen = (typeof state === 'number' ? state : 0) + (action === 'seen' ? 1 : 0);
    const coming = action === 'coming' || settings.show === 'coming';
    return card(
      { summary: '1 arriving today', state: seen, save: action === 'coming' ? { show: [option('coming', 'On the way')] } : undefined },
      row({ align: 'spread' }, text('Arriving today', { style: 'title' }), badge(`Seen ${seen}`, { tone: 'accent' })),
      image('/van.png', 'A van', { ratio: 6 }),
      list(item('Snorkels', { detail: 'Out for delivery', icon: 'truck', open: 'parcel/1' }), !coming && item('Sunscreen', { detail: 'Delivered', icon: 'check' })),
      row({}, button('Seen it', 'seen'), button('Only what’s coming', 'coming')),
    );
  },
);

let glasses = 3;
const water = new Cards('Water').card('water', { title: 'Water', icon: 'droplet' }, ({ action, value }) => {
  if (action === 'set') glasses = Number(value);
  return card({ summary: `${glasses} glasses` }, stat('Today', `${glasses} glasses`), slider('Glasses', 'set', glasses, { max: 10 }));
});

const HOME = 'http://home.local:18081/';
/** Whether the computer can reach the server. */
export const reach = { server: true, key: false };
/** Every question, and which way it came. */
export const askedOf: string[] = [];

const offers = async (cards: Cards) => parseDescription((await cards.answer('', {})) ?? '').cards;
const idOf = (question: DeskCardQuestion) => (question.ask === 'event' ? ` ${question.event.id.slice(-6)}` : '');
const source = { titles: {}, name: null, image: null, direct: false, private: false };

export const sources = async (): Promise<DeskSource[]> => [
  { ...source, id: 'home', url: HOME, name: 'Home server', image: '/home.png', cards: await offers(parcels), on: ['parcels'], direct: !reach.key, private: reach.key },
  { ...source, id: 'app', url: 'app://com.example.water', cards: await offers(water), on: ['water'], app: { packageName: 'com.example.water', label: 'Water', trusted: true } },
];

const news = (state: string | null): DeskKitExtra => ({ state, news: false });
const kit = (type: string, title: string, data: DeskCard['data'], extra?: DeskKitExtra): DeskCard => ({ id: `sample_${type}`, type, title, summary: '', by: 'kit', collapsed: false, updatedAt: Date.now(), data, extra });

export const KIT_CARDS = [
  kit('remote', 'Parcels', { server: 'home', kind: 'parcels', ref: 'parcels-ref', settings: {} }, news('4')),
  kit('app', 'Water', { server: 'app', kind: 'water', settings: {} }, news(null)),
];

const PLACES: Record<string, Cards> = { home: parcels, app: water };

/** As the phone asks for a computer. */
export async function throughPhone({ data }: DeskCard, question: DeskCardQuestion): Promise<string> {
  const part = question.ask === 'event' ? ('page' in question ? '/page' : '') : question.ask === 'render' ? '' : `/${question.ask}`;
  askedOf.push(`phone ${data.kind}${part} ${question.ask} ${question.state}${idOf(question)}`);
  const xml = await PLACES[String(data.server)].answer(`${data.kind}${part}`, question);
  if (xml === null) throw new Error('There’s nothing at that address any more.');
  return xml;
}

export const picture = PIXEL;

/** As the server hears from the computer. */
export async function straight(url: string, body: string | undefined): Promise<string | null> {
  if (!reach.server) {
    if (body) askedOf.push(`missed${idOf(JSON.parse(body) as DeskCardQuestion)}`);
    throw new Error('Couldn’t reach the server.');
  }
  const { origin, pathname } = new URL(url);
  if (`${origin}/` !== HOME) throw new Error(`Nobody asked for ${url}`);
  if (body === undefined) {
    askedOf.push(`straight ${pathname}`);
    return PIXEL;
  }
  const question = JSON.parse(body) as DeskCardQuestion;
  askedOf.push(`straight ${pathname} ${question.ask} ${question.state}${idOf(question)}`);
  return parcels.answer(pathname, question);
}
