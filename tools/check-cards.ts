/**
 * Checks cards the way Leaf reads them, and says what Leaf would refuse or quietly ignore (docs/MAKING_CARDS.md).
 *
 *   bun tools/check-cards.ts http://localhost:18081     every card of a server, with every question Leaf asks
 *   LEAF_KEY=leaf1_… bun tools/check-cards.ts https://…     the same, with an access key
 *   bun tools/check-cards.ts card.xml                   one answer from a file ("-": what's piped in)
 *
 * It taps nothing and runs no assistant actions. Ends with 1 if anything has to be fixed.
 */
import { routeOf, type CardPart } from '../src/external/address';
import { iconList } from '../src/external/iconList';
import { CARDKIT, parseActions, parseCard, parseDescription, parseGlance, parseMore, parseOptions, parsePage, parseReply, parseStored, settingValues, viewOf, withNotes, type CardAnswer, type Note, type Part } from '../src/external/format';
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
  const hello = { version: CARDKIT, locale: 'en-AU' };
  const xml = await post(server, '', { ...hello, ask: 'describe' });
  const description = xml === null ? null : check(`${server} (the list of cards)`, xml, parseDescription);
  for (const { kind, settings, glance, assistant, stores, kit } of description?.cards ?? []) {
    const context = { ...hello, timeZone: 'Australia/Perth', card: 'check-cards', settings: settingValues(settings, {}), state: null };
    const ask = async <T>(part: CardPart | undefined, body: object, parse: (xml: string) => T) => {
      const url = routeOf(server, kind, part);
      const answer = await post(url, [kind, part].filter(Boolean).join('/'), body);
      return answer === null ? (console.log(`    ↑ ${url}`), null) : check(url, answer, parse);
    };
    if ((kit ?? 1) > CARDKIT) say('!', `“${kind}” is made for CardKit ${kit}, newer than the ${CARDKIT} here`);
    const card = await ask(undefined, { ...context, ask: 'render' }, parseCard);
    if (card && card.status === 'ok' && !viewOf(card, 'expanded') && !viewOf(card, 'collapsed')) say('!', 'It has nothing to show');
    if (card) await checkPages(card, (page) => ask('page', { ...context, ask: 'page', page }, parsePage), (page, list, from) => ask('more', { ...context, ask: 'more', page, list, from }, parseMore));
    for (const field of settings) {
      if ('from' in field && field.from !== 'here') await ask('options', { ...context, ask: 'options', key: field.key, query: field.from === 'search' ? 'a' : '' }, parseOptions);
    }
    if (glance) await ask('ataglance', { ...context, ask: 'ataglance' }, parseGlance);
    if (assistant) await ask('assistant', { ...hello, ask: 'actions' }, parseActions);
    if (stores) await ask('data', { ...hello, ask: 'data', clear: [] }, parseStored);
    else {
      warnings += 1;
      say('!', `“${kind}” doesn’t say what it keeps (data="true", then /${kind}/data), so Leaf can’t show or clear it`);
    }
  }
}

/** Where a card's taps and links lead, and its lists that go on. */
function leads(part: Part | null | undefined, pages: Set<string>, lists: Map<string, string>): void {
  if (!part) return;
  if ('tap' in part && part.tap?.open) pages.add(part.tap.open);
  if (part.type === 'text') for (const span of part.spans ?? []) if (span.open) pages.add(span.open);
  if (part.type === 'list') {
    for (const item of part.items) if (item.tap?.open) pages.add(item.tap.open);
    if (part.id && part.more !== null) lists.set(part.id, part.more);
  }
  if ('children' in part) for (const child of part.children) leads(child, pages, lists);
}

/** One page of each sort is enough: "story/1" and "story/2" are drawn by the same code. */
async function checkPages(card: CardAnswer, askPage: (page: string) => Promise<CardAnswer | null>, askMore: (page: string | null, list: string, from: string) => Promise<unknown>): Promise<void> {
  const sorts = new Set<string>();
  const waiting: [string | null, CardAnswer][] = [[null, card], ...Object.entries(card.pages ?? {})];
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    const [page, answer] = next;
    const pages = new Set<string>();
    const lists = new Map<string, string>();
    for (const view of Object.values(answer.views)) leads(view, pages, lists);
    for (const [list, from] of lists) await askMore(page, list, from);
    for (const name of pages) {
      const sort = name.split('/')[0];
      if (sorts.has(sort) || sorts.size >= 20) continue;
      sorts.add(sort);
      const got = await askPage(name);
      if (got?.status === 'error') fail(`Its page “${name}” says: ${got.message ?? 'something went wrong'}`);
      if (got) waiting.push([name, got]);
    }
  }
}

const PARSERS: Record<string, (xml: string) => unknown> = { cards: parseDescription, card: parseCard, page: parsePage, more: parseMore, options: parseOptions, ataglance: parseGlance, assistant: parseActions, reply: parseReply, data: parseStored };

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
