/**
 * An example server of remote cards (docs/EXTERNAL_CARDS.md): disk space on the machine it runs on, and one of every part.
 *
 *   HOST=0.0.0.0 PORT=18080 bun tools/remote-cards/server.ts
 *
 * Without HOST it listens on this machine only. It speaks plain http, so switch on Allow http in Leaf (Settings → Backup &
 * advanced) and add its home network or Tailscale address.
 */
import { statfs } from 'node:fs/promises';

const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? 18080);

const description = {
  version: 1,
  name: 'Example server',
  cards: [
    {
      kind: 'disk',
      title: 'Disk space',
      icon: 'hard-drive',
      about: 'How full a disk on the server is.',
      half: true,
      settings: [{ key: 'warnAt', type: 'number', label: 'Warn when over (%)', default: 85, min: 50, max: 95, step: 5 }],
    },
    {
      kind: 'parts',
      title: 'Every part',
      icon: 'box',
      about: 'One of everything a card can be made of.',
      settings: [
        { key: 'name', type: 'text', label: 'Your name', placeholder: 'Sam', default: '' },
        { key: 'tone', type: 'choice', label: 'Tone', options: [{ value: 'accent', label: 'Accent' }, { value: 'good', label: 'Good' }, { value: 'bad', label: 'Bad' }], default: 'accent' },
        { key: 'more', type: 'switch', label: 'Show the list', default: true, help: 'Only when the card is expanded.' },
      ],
    },
  ],
};

interface Ask {
  ask: 'describe' | 'render' | 'event';
  kind: string;
  view: 'collapsed' | 'expanded' | 'fullscreen';
  settings: Record<string, string | number | boolean>;
  state: string | null;
  event?: { id: string; action: string; value: string | number | boolean | null; inputs: Record<string, string> };
}

const gb = (bytes: number) => `${(bytes / 1e9).toFixed(0)} GB`;

async function disk({ view, settings }: Ask) {
  const fs = await statfs('/');
  const total = fs.blocks * fs.bsize;
  const free = fs.bavail * fs.bsize;
  const used = 1 - free / total;
  const over = used * 100 > Number(settings.warnAt);
  return {
    version: 1,
    status: 'ok',
    summary: `${gb(free)} free`,
    refreshAfter: 900,
    body: {
      type: 'column',
      children: [
        { type: 'text', text: `${gb(free)} free`, style: 'big', tone: over ? 'warning' : 'normal' },
        { type: 'progress', value: used, tone: over ? 'warning' : 'accent' },
        { type: 'text', text: `${Math.round(used * 100)}% of ${gb(total)} used`, style: 'small', tone: 'muted', hidden: view === 'collapsed' },
      ],
    },
  };
}

/** Stateless: the count and the switch live in `state`, which Leaf hands back each time. */
function parts({ view, settings, state, event }: Ask) {
  const now = { taps: 0, on: false, said: '', ...(JSON.parse(state ?? '{}') as object) };
  if (event?.action === 'tap') now.taps += 1;
  if (event?.action === 'flip') now.on = event.value === true;
  if (event?.action === 'say') now.said = event.inputs.words ?? '';
  const open = view !== 'collapsed';
  return {
    version: 1,
    status: 'ok',
    summary: `${now.taps} taps`,
    state: JSON.stringify(now),
    message: event?.action === 'say' ? 'Got it' : null,
    body: {
      type: 'column',
      gap: 'medium',
      children: [
        {
          type: 'row',
          align: 'spread',
          children: [
            { type: 'text', text: `Hello ${settings.name || 'there'}`, style: 'title', tone: settings.tone, grow: true },
            { type: 'icon', name: 'smile', tone: settings.tone },
          ],
        },
        { type: 'row', children: [{ type: 'text', text: 'Next hour in' }, { type: 'time', at: Math.ceil(Date.now() / 3.6e6) * 3.6e6, show: 'countdown', tone: 'accent' }] },
        { type: 'divider', hidden: !open },
        { type: 'list', hidden: !open || settings.more === false, items: [{ title: 'Tap me', detail: `Tapped ${now.taps} times`, icon: 'zap', trailing: 'now', action: 'tap' }, { title: 'Just to read', icon: 'info' }] },
        { type: 'switch', label: 'A switch', on: now.on, action: 'flip', hidden: !open },
        { type: 'input', id: 'words', label: now.said ? `You said: ${now.said}` : 'Say something', placeholder: 'Hello', action: 'say', hidden: !open },
        {
          type: 'row',
          wrap: true,
          children: [
            { type: 'button', text: 'Tap', icon: 'plus', kind: 'main', action: 'tap' },
            { type: 'button', text: 'Ask first', kind: 'danger', action: 'tap', confirm: 'Count another tap?' },
          ],
        },
        { type: 'link', text: 'Leaf on GitHub', url: 'https://github.com/harshpatel0/leaf', hidden: !open },
        { type: 'hologram', fallback: { type: 'text', text: 'A part this Leaf doesn’t know, drawn another way.', style: 'small', tone: 'muted' }, hidden: !open },
      ],
    },
  };
}

export async function answer(ask: Ask): Promise<object> {
  if (ask.ask === 'describe') return description;
  if (ask.kind === 'disk') return disk(ask);
  if (ask.kind === 'parts') return parts(ask);
  return { version: 1, status: 'error', message: 'This server has no card like that.' };
}

if (import.meta.main) {
  Bun.serve({
    port: PORT,
    hostname: HOST,
    async fetch(request) {
      if (request.method !== 'POST') return new Response('A server of Leaf cards. Add its address in Leaf.\n');
      try {
        return Response.json(await answer((await request.json()) as Ask));
      } catch {
        return new Response('Not a question from Leaf.\n', { status: 400 });
      }
    },
  });
  console.log(`Cards on http://${HOST}:${PORT}`);
}
