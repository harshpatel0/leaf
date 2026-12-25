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

// ------------------------------------------------------------------ writing XML safely

/** A finished piece of XML, told apart from text that still has to be escaped. */
class Xml {
  constructor(readonly source: string) {}
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;', '\n': '&#10;' };
const escape = (text: string) => text.replace(/[&<>"'\n]/g, (c) => ESCAPES[c]);

type Value = Xml | Xml[] | string | number | boolean | null | undefined;

/** xml`<text>${name}</text>`: whatever is put in is escaped, so a "&" or "<" in it can't break the card. */
function xml(parts: TemplateStringsArray, ...values: Value[]): Xml {
  const write = (value: Value): string =>
    value instanceof Xml ? value.source : Array.isArray(value) ? value.map(write).join('') : value == null ? '' : escape(String(value));
  return new Xml(parts.reduce((out, part, i) => out + write(values[i - 1]) + part));
}

// ------------------------------------------------------------------ the cards

const description = xml`
<cards version="1" name="Example server">
  <card kind="disk" title="Disk space" icon="hard-drive" half="true" ataglance="true" assistant="true" about="How full a disk on the server is.">
    <setting key="warnAt" type="number" label="Warn when over (%)" default="85" min="50" max="95" step="5"/>
  </card>
  <card kind="parts" title="Every part" icon="box" ataglance="true" assistant="true" about="One of everything a card can be made of.">
    <setting key="name" type="text" label="Your name" placeholder="Sam"/>
    <setting key="tone" type="choice" label="Tone" default="accent">
      <option value="accent">Accent</option>
      <option value="good">Good</option>
      <option value="bad">Bad</option>
    </setting>
    <setting key="more" type="switch" label="Show the list" default="true" help="Only when the card is expanded."/>
  </card>
</cards>`;

/** What Leaf sends (JSON). Which card it's about is in the address: /disk, /disk/ataglance, /disk/assistant. */
interface Ask {
  ask: 'describe' | 'render' | 'event' | 'ataglance' | 'actions' | 'run';
  settings: Record<string, string | number | boolean>;
  state: string | null;
  /** A tap. `item`: the At a Glance item it was on. */
  event?: { id: string; action: string; value: string | number | boolean | null; inputs: Record<string, string>; item?: string };
  /** With `run`: which action, and what filled its phrase's blanks. */
  action?: string;
  inputs?: Record<string, string>;
}

const gb = (bytes: number) => `${(bytes / 1e9).toFixed(0)} GB`;

async function space(warnAt: Ask['settings'][string]) {
  const fs = await statfs('/');
  const total = fs.blocks * fs.bsize;
  const free = fs.bavail * fs.bsize;
  const used = 1 - free / total;
  return { total, free, used, over: used * 100 > Number(warnAt) };
}

async function disk({ settings }: Ask): Promise<Xml> {
  const { total, free, used, over } = await space(settings.warnAt);
  const amount = xml`<text style="big" tone="${over ? 'warning' : 'normal'}">${gb(free)} free</text>`;
  const bar = xml`<progress value="${used}" tone="${over ? 'warning' : 'accent'}"/>`;
  // No <fullscreen>: it borrows <expanded>.
  return xml`
<card version="1" summary="${gb(free)} free" refreshAfter="900">
  <pinned><text tone="${over ? 'warning' : 'muted'}">${gb(free)} free</text><progress value="${used}"/></pinned>
  <half>${amount}</half>
  <collapsed>${amount}${bar}</collapsed>
  <expanded>
    ${amount}
    ${bar}
    <text style="small" tone="muted">${Math.round(used * 100)}% of ${gb(total)} used</text>
  </expanded>
</card>`;
}

/** Stateless: the count and the switch live in <state>, which Leaf hands back each time. */
function parts({ settings, state, event }: Ask): Xml {
  const now = { taps: 0, on: false, said: '', ...(JSON.parse(state ?? '{}') as object) };
  if (event?.action === 'tap') now.taps += 1;
  if (event?.action === 'flip') now.on = event.value === true;
  if (event?.action === 'say') now.said = event.inputs.words ?? '';
  const hello = xml`
    <row align="spread">
      <text style="title" tone="${settings.tone}" grow="true">Hello ${settings.name || 'there'}</text>
      <icon name="smile" tone="${settings.tone}"/>
    </row>`;
  const buttons = xml`
    <row wrap="true">
      <button icon="plus" kind="main" action="tap">Tap</button>
      <button kind="danger" action="tap" confirm="Count another tap?">Ask first</button>
    </row>`;
  return xml`
<card version="1" summary="${now.taps} taps" message="${event?.action === 'say' ? 'Got it' : ''}">
  <state>${JSON.stringify(now)}</state>
  <pinned>
    <text tone="muted" grow="true">${now.taps} taps</text>
    <button icon="plus" action="tap">Tap</button>
  </pinned>
  <collapsed>
    ${hello}
    ${buttons}
  </collapsed>
  <expanded>
    <column gap="medium">
      ${hello}
      <row>
        <text>Next hour in</text>
        <time at="${Math.ceil(Date.now() / 3.6e6) * 3.6e6}" show="countdown" tone="accent"/>
      </row>
      <divider/>
      <list hidden="${settings.more === false}">
        <item icon="zap" detail="Tapped ${now.taps} times" trailing="now" action="tap">Tap me</item>
        <item icon="info">Just to read</item>
      </list>
      <switch on="${now.on}" action="flip">A switch</switch>
      <input id="words" label="${now.said ? `You said: ${now.said}` : 'Say something'}" placeholder="Hello" action="say"/>
      ${buttons}
      <link url="https://github.com/harshpatel0/leaf">Leaf on GitHub</link>
      <hologram><fallback><text style="small" tone="muted">A part this Leaf doesn’t know, drawn another way.</text></fallback></hologram>
    </column>
  </expanded>
  <fullscreen>
    <text style="big">Full screen</text>
    <text>This view is its own. You’ve tapped ${now.taps} times.</text>
    ${buttons}
  </fullscreen>
</card>`;
}

// ------------------------------------------------------------------ At a Glance

/** Only when there's something to say: an empty <ataglance/> shows nothing. */
async function diskGlance({ settings }: Ask): Promise<Xml> {
  const { free, used, over } = await space(settings.warnAt);
  const item = xml`<item id="full" icon="hard-drive" title="Disk ${Math.round(used * 100)}% full">${gb(free)} left</item>`;
  return xml`<ataglance version="1" refreshAfter="900">${over ? item : ''}</ataglance>`;
}

/** Said hello to, until this server stops. (Leaf hides what's swiped away by itself; this is a button.) */
let greeted = false;

function partsGlance({ event }: Ask): Xml {
  if (event?.action === 'wave') greeted = true;
  const item = xml`<item id="hello" icon="smile" title="Hello from the example server" button="Wave back" action="wave">Tap to open its card</item>`;
  return xml`<ataglance version="1" refreshAfter="300" message="${event ? 'Waved' : ''}">${greeted ? '' : item}</ataglance>`;
}

// ------------------------------------------------------------------ Leaf Assistant

async function diskAssistant({ ask, settings }: Ask): Promise<Xml> {
  if (ask === 'actions') {
    return xml`
<assistant version="1">
  <action id="space" label="Check the server’s disk">
    <say>how full is the server</say>
    <say>how much space is left on the server</say>
  </action>
</assistant>`;
  }
  const { total, free, used } = await space(settings.warnAt);
  return xml`<reply version="1" say="${gb(free)} free"><line>${Math.round(used * 100)}% of ${gb(total)} used</line></reply>`;
}

function partsAssistant({ ask, action, inputs }: Ask): Xml {
  if (ask === 'actions') {
    return xml`
<assistant version="1">
  <action id="greet" label="Say hello">
    <say>say hello to {name}</say>
  </action>
  <action id="wave" label="Bring back the greeting" confirm="Show the example server’s greeting in At a Glance again?">
    <say>bring back the greeting</say>
  </action>
</assistant>`;
  }
  if (action === 'wave') greeted = false;
  return action === 'wave' ? xml`<reply version="1" say="It’ll be back in a few minutes."/>` : xml`<reply version="1" say="Hello, ${inputs?.name ?? 'you'}!"/>`;
}

// ------------------------------------------------------------------ the addresses

type Route = (ask: Ask) => Xml | Promise<Xml>;

const ROUTES: Record<string, Route> = {
  '/': () => description,
  '/disk': disk,
  '/disk/ataglance': diskGlance,
  '/disk/assistant': diskAssistant,
  '/parts': parts,
  '/parts/ataglance': partsGlance,
  '/parts/assistant': partsAssistant,
};

/** Null: there's nothing at that address. */
export async function answer(path: string, ask: Ask): Promise<string | null> {
  const route = Object.hasOwn(ROUTES, path) ? ROUTES[path] : null;
  return route ? (await route(ask)).source.trim() : null;
}

if (import.meta.main) {
  Bun.serve({
    port: PORT,
    hostname: HOST,
    async fetch(request) {
      if (request.method !== 'POST') return new Response('A server of Leaf cards. Add its address in Leaf.\n');
      try {
        const xml = await answer(new URL(request.url).pathname, (await request.json()) as Ask);
        if (xml === null) return new Response('No card at this address.\n', { status: 404 });
        return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
      } catch {
        return new Response('Not a question from Leaf.\n', { status: 400 });
      }
    },
  });
  console.log(`Cards on http://${HOST}:${PORT}`);
}
