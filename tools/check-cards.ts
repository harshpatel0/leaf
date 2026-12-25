/**
 * Checks cards the way Leaf reads them, and says what Leaf would refuse or quietly ignore (docs/MAKING_CARDS.md).
 *
 *   bun tools/check-cards.ts http://localhost:18081     every card of a server, with every question Leaf asks
 *   LEAF_KEY=leaf1_… bun tools/check-cards.ts https://…     the same, with an access key
 *   bun tools/check-cards.ts card.xml                   one answer from a file ("-": what's piped in)
 *
 * It taps nothing and runs no assistant actions. Ends with 1 if anything has to be fixed.
 */
import { routeOf } from '../src/external/address';
import { iconList } from '../src/external/iconList';
import { FORMAT_VERSION, parseActions, parseCard, parseDescription, parseGlance, parseReply, parseStored, settingValues, viewOf, withNotes, type Note } from '../src/external/format';
import { sealed } from './card-kits/leafcards';
import { parseXml, type XmlElement } from '../src/external/xml';

/** From the environment, not the command line, where it would stay in the shell's history. */
const key = process.env.LEAF_KEY || null;

let problems = 0;
let warnings = 0;
const say = (mark: string, text: string) => console.log(`  ${mark} ${text}`);
const fail = (text: string) => {
  problems += 1;
  say('✗', text);
};

/** Names in `icon`s that Leaf doesn't have, which it draws as a globe. */
function unknownIcons(el: XmlElement): Note[] {
  const name = el.name === 'icon' ? el.attributes.get('name') : el.attributes.get('icon');
  const mine = name && !(iconList as readonly string[]).includes(name) ? [{ line: el.line, text: `There’s no icon called “${name}”, so it’s drawn as a globe` }] : [];
  return [...mine, ...el.children.flatMap(unknownIcons)];
}

/** Reads one answer and reports on it. Null when Leaf couldn't use it at all. */
function check<T>(what: string, xml: string, parse: (xml: string) => T): T | null {
  console.log(what);
  try {
    const { value, notes } = withNotes(() => parse(xml));
    const all = [...notes, ...unknownIcons(parseXml(xml))].sort((a, b) => a.line - b.line);
    warnings += all.length;
    for (const { line, text } of all) say('!', `line ${line}: ${text}`);
    if (all.length === 0) say('✓', 'fine');
    return value;
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** `to`: the address under the server's own. */
async function post(url: string, to: string, body: object): Promise<string | null> {
  try {
    const seal = key ? await sealed(key, to, body) : null;
    const response = await fetch(url, { method: 'POST', body: seal?.body ?? JSON.stringify(body), headers: seal?.headers ?? { 'Content-Type': 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    if (response.ok) return seal ? new TextDecoder().decode(await seal.open(new Uint8Array(await response.arrayBuffer()))) : await response.text();
    if (response.status === 401) fail(key ? 'It doesn’t take this access key' : 'It needs an access key: put it in LEAF_KEY');
    else fail(response.status >= 300 && response.status < 400 ? 'It redirects, which Leaf doesn’t follow' : `It answered ${response.status}`);
  } catch (e) {
    fail(`No answer: ${e instanceof Error ? e.message : e}`);
  }
  return null;
}

async function checkServer(server: string): Promise<void> {
  const hello = { version: FORMAT_VERSION, locale: 'en-AU' };
  const xml = await post(server, '', { ...hello, ask: 'describe' });
  const description = xml === null ? null : check(`${server} (the list of cards)`, xml, parseDescription);
  for (const { kind, settings, glance, assistant, stores, login } of description?.cards ?? []) {
    const context = { ...hello, timeZone: 'Australia/Perth', card: 'check-cards', settings: settingValues(settings, {}), state: null };
    const ask = async <T>(part: 'ataglance' | 'assistant' | 'data' | undefined, body: object, parse: (xml: string) => T) => {
      const url = routeOf(server, kind, part);
      const answer = await post(url, [kind, part].filter(Boolean).join('/'), body);
      return answer === null ? (console.log(`    ↑ ${url}`), null) : check(url, answer, parse);
    };
    if (login && !key) {
      console.log(`${routeOf(server, kind)}\n  – needs an access key, so it wasn’t checked: put one in LEAF_KEY`);
      continue;
    }
    const card = await ask(undefined, { ...context, ask: 'render' }, parseCard);
    if (card && card.status === 'ok' && !viewOf(card, 'expanded') && !viewOf(card, 'collapsed')) say('!', 'It has nothing to show');
    if (glance) await ask('ataglance', { ...context, ask: 'ataglance' }, parseGlance);
    if (assistant) await ask('assistant', { ...hello, ask: 'actions' }, parseActions);
    if (stores) await ask('data', { ...hello, ask: 'data', clear: [] }, parseStored);
    else {
      warnings += 1;
      say('!', `“${kind}” doesn’t say what it keeps (data="true", then /${kind}/data), so Leaf can’t show or clear it`);
    }
  }
}

const PARSERS: Record<string, (xml: string) => unknown> = { cards: parseDescription, card: parseCard, ataglance: parseGlance, assistant: parseActions, reply: parseReply, data: parseStored };

const target = process.argv[2];
if (!target) {
  console.log('Give it a server’s address, or a file with one answer in it.');
  process.exit(2);
}
if (/^https?:\/\//.test(target)) await checkServer(target);
else {
  const xml = await (target === '-' ? Bun.stdin : Bun.file(target)).text();
  const root = /<([a-z]+)[\s/>]/.exec(xml.replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->/g, ''))?.[1] ?? '';
  check(target, xml, PARSERS[root] ?? parseCard);
}
console.log(problems + warnings === 0 ? '\nAll good.' : `\n${problems} to fix, ${warnings} that Leaf ignores.`);
process.exit(problems > 0 ? 1 : 0);
