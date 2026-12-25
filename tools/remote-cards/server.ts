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
  <card kind="disk" title="Disk space" icon="hard-drive" half="true" about="How full a disk on the server is.">
    <setting key="warnAt" type="number" label="Warn when over (%)" default="85" min="50" max="95" step="5"/>
  </card>
  <card kind="parts" title="Every part" icon="box" about="One of everything a card can be made of.">
    <setting key="name" type="text" label="Your name" placeholder="Sam"/>
    <setting key="tone" type="choice" label="Tone" default="accent">
      <option value="accent">Accent</option>
      <option value="good">Good</option>
      <option value="bad">Bad</option>
    </setting>
    <setting key="more" type="switch" label="Show the list" default="true" help="Only when the card is expanded."/>
  </card>
</cards>`;

/** What Leaf sends (JSON). */
interface Ask {
  ask: 'describe' | 'render' | 'event';
  kind: string;
  settings: Record<string, string | number | boolean>;
  state: string | null;
  event?: { id: string; action: string; value: string | number | boolean | null; inputs: Record<string, string> };
}

const gb = (bytes: number) => `${(bytes / 1e9).toFixed(0)} GB`;

async function disk({ settings }: Ask): Promise<Xml> {
  const fs = await statfs('/');
  const total = fs.blocks * fs.bsize;
  const free = fs.bavail * fs.bsize;
  const used = 1 - free / total;
  const over = used * 100 > Number(settings.warnAt);
  const amount = xml`<text style="big" tone="${over ? 'warning' : 'normal'}">${gb(free)} free</text>`;
  const bar = xml`<progress value="${used}" tone="${over ? 'warning' : 'accent'}"/>`;
  // No <fullscreen>: it borrows <expanded>.
  return xml`
<card version="1" summary="${gb(free)} free" refreshAfter="900">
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

export async function answer(ask: Ask): Promise<string> {
  if (ask.ask === 'describe') return description.source;
  if (ask.kind === 'disk') return (await disk(ask)).source;
  if (ask.kind === 'parts') return parts(ask).source;
  return xml`<card version="1" status="error" message="This server has no card like that."/>`.source;
}

if (import.meta.main) {
  Bun.serve({
    port: PORT,
    hostname: HOST,
    async fetch(request) {
      if (request.method !== 'POST') return new Response('A server of Leaf cards. Add its address in Leaf.\n');
      try {
        return new Response((await answer((await request.json()) as Ask)).trim(), { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
      } catch {
        return new Response('Not a question from Leaf.\n', { status: 400 });
      }
    },
  });
  console.log(`Cards on http://${HOST}:${PORT}`);
}
