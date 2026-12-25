/**
 * An example server of remote cards (docs/MAKING_CARDS.md): disk space on the machine it runs on, and one of every part.
 *
 *   HOST=0.0.0.0 PORT=18080 bun tools/remote-cards/server.ts
 *
 * With LEAF_KEYS set there's a private card too. Without HOST it listens on this machine only. It speaks plain http, so switch on Allow http in Leaf (Settings → Backup &
 * advanced) and add its home network or Tailscale address.
 */
import { statfs } from 'node:fs/promises';

import {
  badge, box, button, card, Cards, chart, choice, column, divider, Element, glanceItem, grid, icon, input, item, link, list, progress, ring, row, setting, slider, stat, stepper, storedItem, text, time, toggle, type Ask, type Tone,
} from '../card-kits/leafcards';

const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? 18080);

/** Access keys, with commas between them. Make one with `bun -e "console.log(require('./tools/card-kits/leafcards').makeKey('sam'))"`. */
const KEYS = process.env.LEAF_KEYS?.split(',').filter(Boolean) ?? [];

export const cards = new Cards('Example server', { keys: KEYS });

// ------------------------------------------------------------------ disk space

const gb = (bytes: number) => `${(bytes / 1e9).toFixed(0)} GB`;

async function space({ settings }: Ask) {
  const fs = await statfs('/');
  const total = fs.blocks * fs.bsize;
  const free = fs.bavail * fs.bsize;
  const used = 1 - free / total;
  return { total, free, used, percent: `${Math.round(used * 100)}%`, over: used * 100 > Number(settings.warnAt) };
}

cards.card(
  'disk',
  {
    title: 'Disk space',
    login: false,
    icon: 'hard-drive',
    half: true,
    about: 'How full a disk on the server is.',
    settings: [setting.number('warnAt', 'Warn when over (%)', 85, { min: 50, max: 95, step: 5 })],
    // Only when there's something to say.
    glance: async (ask) => {
      const { free, percent, over } = await space(ask);
      return [over && glanceItem('full', `Disk ${percent} full`, `${gb(free)} left`, { icon: 'hard-drive' })];
    },
    // It keeps nothing.
    stored: () => [],
    assistant: {
      space: {
        label: 'Check the server’s disk',
        phrases: ['how full is the server', 'how much space is left on the server'],
        run: async (ask) => {
          const { free, total, percent } = await space(ask);
          return [`${gb(free)} free`, `${percent} of ${gb(total)} used`];
        },
      },
    },
  },
  async (ask) => {
    const { free, total, used, percent, over } = await space(ask);
    const tone: Tone = over ? 'warning' : 'accent';
    const amount = text(`${gb(free)} free`, { style: 'big', tone: over ? 'warning' : 'normal' });
    return card({
      summary: `${gb(free)} free`,
      refreshAfter: 900,
      pinned: [text(`${gb(free)} free`, { tone: over ? 'warning' : 'muted' }), progress(used)],
      half: ring(used, percent, { label: 'used', size: 'large', tone }),
      collapsed: [amount, progress(used, { tone })],
      // No fullscreen: it borrows expanded.
      expanded: row({ gap: 'large' }, ring(used, percent, { size: 'large', tone }), column({ grow: true }, amount, text(`of ${gb(total)}`, { tone: 'muted' }))),
    });
  },
);

// ------------------------------------------------------------------ one of every part

/** Said hello to, until this server stops. (Leaf hides what's swiped away by itself; this is a button.) */
let greeted = false;

const START = { taps: 0, on: false, said: '', tab: 'show', level: 40, count: 3, bread: false };

function every({ settings, state, action, value, inputs }: Ask): Element {
  // Stateless: everything lives in the state, which Leaf hands back each time.
  const now = { ...START, ...(state as Partial<typeof START> | null) };
  if (action === 'tap') now.taps += 1;
  if (action === 'flip') now.on = value === true;
  if (action === 'say') now.said = inputs.words ?? '';
  if (action === 'tab') now.tab = String(value);
  if (action === 'level') now.level = Number(value);
  if (action === 'count') now.count = Number(value);
  if (action === 'bread') now.bread = !now.bread;

  const tone = settings.tone as Tone;
  const hello = row({ align: 'spread' }, text(`Hello ${settings.name || 'there'}`, { style: 'title', tone, grow: true }), icon('smile', { tone }));
  const buttons = row({ wrap: true }, button('Tap', 'tap', { icon: 'plus', kind: 'main' }), button('Ask first', 'tap', { kind: 'danger', confirm: 'Count another tap?' }));

  const show = [
    grid({ columns: 2 }, stat('Inside', '22°', { change: '+1.5 today', tone: 'good', icon: 'thermometer' }), ring(now.level / 100, `${now.level}%`, { label: 'Level' })),
    chart([12, 14, 13, 17, 21], { labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }),
    chart([3, 5, 2, 8, 6, 4], { type: 'bars', size: 'small', tone: 'good' }),
    row({}, badge('Live', { tone: 'good' }), badge('Late', { tone: 'warning' }), text('Next hour in'), time(Math.ceil(Date.now() / 3.6e6) * 3.6e6, { tone: 'accent' })),
    box({ tone: 'warning', action: 'tap' }, text('A box to tap', { bold: true }), text(`Tapped ${now.taps} times`, { style: 'small' })),
    settings.more !== false && list(item('Bread', { checked: now.bread, action: 'bread' }), item('Download', { icon: 'download', progress: 0.6, trailing: '60%' }), item('Just to read', { icon: 'info', badge: 'New' })),
    text('mono 0O 1lI', { style: 'mono' }),
    text('Crossed out, in the middle', { strike: true, align: 'centre' }),
    link('Leaf on GitHub', 'https://github.com/harshpatel0/leaf'),
    new Element('hologram', {}, [new Element('fallback', {}, [text('A part this Leaf doesn’t know, drawn another way.', { style: 'small', tone: 'muted' })])]),
  ];
  const use = [
    slider('Level', 'level', now.level, { step: 5, unit: '%' }),
    stepper('Count', 'count', now.count, { min: 0, max: 10 }),
    toggle('A switch', 'flip', now.on),
    divider(),
    input('words', { label: now.said ? `You said: ${now.said}` : 'Say something', placeholder: 'Hello', lines: 2 }),
    button('Say it', 'say', { icon: 'send' }),
    buttons,
  ];
  return card({
    summary: `${now.taps} taps`,
    message: action === 'say' ? 'Got it' : undefined,
    state: now,
    pinned: [text(`${now.taps} taps`, { tone: 'muted', grow: true }), button('Tap', 'tap', { icon: 'plus' })],
    collapsed: [hello, buttons],
    expanded: column({ gap: 'medium' }, hello, choice('tab', { show: 'To look at', use: 'To use' }, now.tab), now.tab === 'use' ? use : show),
    fullscreen: [text('Full screen', { style: 'big' }), text(`This view is its own. You’ve tapped ${now.taps} times.`), chart([12, 14, 13, 17, 21, 19, 24], { size: 'large' }), buttons],
  });
}

cards.card(
  'parts',
  {
    title: 'Every part',
    login: false,
    icon: 'box',
    about: 'One of everything a card can be made of.',
    settings: [
      setting.text('name', 'Your name', '', { placeholder: 'Sam' }),
      setting.choice('tone', 'Tone', { accent: 'Accent', good: 'Good', bad: 'Bad' }, 'accent'),
      setting.toggle('more', 'Show the list', true, { help: 'Only when the card is expanded.' }),
    ],
    glance: ({ action }) => {
      if (action === 'wave') greeted = true;
      return [!greeted && glanceItem('hello', 'Hello from the example server', 'Tap to open its card', { icon: 'smile', button: 'Wave back', action: 'wave' })];
    },
    stored: ({ clear }) => {
      if (clear.includes('greeted')) greeted = false;
      return [greeted && storedItem('greeted', 'That you’ve waved back', 'Until this server stops')];
    },
    assistant: {
      greet: { label: 'Say hello', phrases: ['say hello to {name}'], run: ({ inputs }) => `Hello, ${inputs.name}!` },
      wave: {
        label: 'Bring back the greeting',
        phrases: ['bring back the greeting'],
        confirm: 'Show the example server’s greeting in At a Glance again?',
        run: () => {
          greeted = false;
          return 'It’ll be back in a while.';
        },
      },
    },
  },
  every,
);

// ------------------------------------------------------------------ only with a key

if (KEYS.length > 0) {
  const notes = new Map<string, string>();
  cards.card(
    'private',
    {
      title: 'Private note',
      icon: 'lock',
      about: 'A note only you can see, by your access key.',
      stored: ({ person, clear }) => {
        if (clear.includes('note')) notes.delete(person!);
        return [notes.has(person!) && storedItem('note', 'Your note', 'Until this server stops', { size: notes.get(person!)!.length })];
      },
    },
    ({ person, action, inputs }) => {
      if (action === 'save') notes.set(person!, inputs.note ?? '');
      const note = notes.get(person!);
      return card({ summary: `Signed in as ${person}` }, text(`Hello ${person}`, { style: 'title' }), text(note || 'Nothing here yet.', { tone: note ? 'normal' : 'muted' }), input('note', { placeholder: 'A new note', lines: 3 }), button('Save', 'save', { icon: 'lock', kind: 'main' }));
    },
  );
}

if (import.meta.main) {
  Bun.serve({ port: PORT, hostname: HOST, fetch: cards.fetch });
  console.log(`Cards on http://${HOST}:${PORT}`);
}
