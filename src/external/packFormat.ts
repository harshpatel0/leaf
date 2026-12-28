import { FormatError, parseActions, parseCard, parseDescription, parseGlance, parsePage, LIMITS, type Description } from './format';
import { parseXml, XmlError, type XmlElement } from './xml';

/**
 * A card pack (docs/CARD_PACKS.md): cards kept on the phone, as one XML file or a zip of files. A pack is a source like a server
 * or an app is, asked the same questions, and answered from its own files and, if you've let it run, its own code.
 *
 * No imports but the format and the XML reader, like them: this is the contract, and runs on its own.
 */

export const PACK_LIMITS = {
  files: 200,
  bytes: 10 * 1024 * 1024,
  // With what was fetched, it has to fit in one message to the sandbox.
  codeBytes: 128 * 1024,
  sites: 10,
  /** Fetches for one question: how many at once, how many times over, and how much text comes back. */
  fetches: 5,
  rounds: 3,
  fetchedBytes: 200 * 1024,
  sentBytes: 16 * 1024,
  /** Its name, version and author. */
  name: 60,
  about: 300,
} as const;

export const CODE_FILE = 'pack.js';
export const META_FILE = 'metadata.json';
export const LIST_FILE = 'cards.xml';
/** The only card of a pack made of one XML file. */
export const SINGLE_KIND = 'card';

/** What a pack may ask to be allowed: running its code, and Leaf fetching from its `sites` for that code. */
export type PackPermission = 'code' | 'internet';
const PERMISSIONS: readonly string[] = ['code', 'internet'];

export interface PackMeta {
  name: string;
  version: string | null;
  author: string | null;
  about: string | null;
  permissions: PackPermission[];
  /** The only hosts its code may have fetched from, such as "api.example.com". */
  sites: string[];
}

export interface Pack {
  meta: PackMeta;
  description: Description;
  /** It has code, which only runs if you say so. */
  code: boolean;
}

/** The files that are words, and are read and shown to whoever checks the pack. */
export const isText = (name: string): boolean => /\.(xml|json|js|md|txt)$/i.test(name);
const isPicture = (name: string): boolean => /\.(png|jpe?g|webp|gif)$/i.test(name);

/** Zipping a folder often puts the folder in too: that's taken off. What comes back is what's in front of every name, or "". */
export function wrapperOf(names: string[]): string {
  if (names.includes(META_FILE)) return '';
  const top = names[0]?.split('/')[0];
  return top && names.every((name) => name.startsWith(`${top}/`)) ? `${top}/` : '';
}

const words = (value: unknown, most: number): string | null => (typeof value === 'string' && value.trim() ? value.trim().replace(/\s+/g, ' ').slice(0, most) : null);

export function readMetadata(json: string): PackMeta {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(json.replace(/^\uFEFF/, '')) as Record<string, unknown>;
  } catch {
    throw new FormatError(`${META_FILE} isn’t JSON.`);
  }
  const name = words(data?.name, PACK_LIMITS.name);
  if (!name) throw new FormatError(`${META_FILE} needs a "name".`);
  const asked = data.permissions ?? [];
  if (!Array.isArray(asked)) throw new FormatError(`"permissions" in ${META_FILE} has to be a list.`);
  // One this Leaf doesn't know can't be shown to you, so it can't be allowed.
  const unknown = asked.find((permission) => !PERMISSIONS.includes(permission as string));
  if (unknown !== undefined) throw new FormatError(`It asks for “${String(unknown).slice(0, 40)}”, which this Leaf doesn’t have. Updating Leaf may help.`);
  const permissions = asked as PackPermission[];
  return { name, version: words(data.version, PACK_LIMITS.name), author: words(data.author, PACK_LIMITS.name), about: words(data.about, PACK_LIMITS.about), permissions, sites: readSites(data.sites, permissions.includes('internet')) };
}

/** A public name, with dots, ending in letters: not an address by number, and not something on your own network. */
const SITE_NAME = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;
const HOME_NAMES = /\.(local|localhost|internal|lan|home|arpa|ts\.net)$/;

function readSites(value: unknown, internet: boolean): string[] {
  const sites = value ?? [];
  if (!Array.isArray(sites)) throw new FormatError(`"sites" in ${META_FILE} has to be a list.`);
  if (internet !== sites.length > 0) throw new FormatError(`The "internet" permission and "sites" in ${META_FILE} go together.`);
  if (sites.length > PACK_LIMITS.sites) throw new FormatError('It asks for too many sites.');
  const bad = sites.find((site) => typeof site !== 'string' || site.length > 100 || !SITE_NAME.test(site) || HOME_NAMES.test(site));
  if (bad !== undefined) throw new FormatError(`“${String(bad).slice(0, 60)}” isn’t a site a pack can ask for. It takes names such as api.example.com.`);
  return sites as string[];
}

/** Which parser each of a pack's XML files has to get through. */
function check(name: string, xml: string, kinds: Set<string>): void {
  const [first, second] = name.split('/');
  try {
    if (second === undefined) {
      if (kinds.has(first.replace(/\.xml$/, ''))) parseCard(xml);
    } else if (kinds.has(first)) {
      if (second === 'pages') parsePage(xml);
      else if (name === `${first}/ataglance.xml`) parseGlance(xml);
      else if (name === `${first}/assistant.xml`) parseActions(xml);
    }
  } catch (e) {
    throw new FormatError(`${name}: ${e instanceof Error ? e.message : 'it couldn’t be read.'}`);
  }
}

/** Reads a whole pack before any of it is added. `names`: every file in it. `files`: what the text ones say. */
export function readPack(names: string[], files: Record<string, string>): Pack {
  const stray = names.find((name) => !isText(name) && !isPicture(name));
  if (stray) throw new FormatError(`It has a file Leaf doesn’t take: ${stray}`);
  const script = names.find((name) => /\.js$/i.test(name) && name !== CODE_FILE);
  if (script) throw new FormatError(`Code has to be in ${CODE_FILE}, and it has ${script}.`);
  if (!files[META_FILE]) throw new FormatError(`It has no ${META_FILE}.`);
  const meta = readMetadata(files[META_FILE]);
  if (!files[LIST_FILE]) throw new FormatError(`It has no ${LIST_FILE}.`);
  let description: Description;
  try {
    description = parseDescription(files[LIST_FILE]);
  } catch (e) {
    throw new FormatError(`${LIST_FILE}: ${e instanceof Error ? e.message : 'it couldn’t be read.'}`);
  }
  if (description.cards.length === 0) throw new FormatError(`${LIST_FILE} has no cards in it.`);
  // Its file would be one of the pack's own.
  const taken = description.cards.find((card) => `${card.kind}.xml` === LIST_FILE);
  if (taken) throw new FormatError(`A card can’t be of the kind “${taken.kind}”.`);
  const code = names.includes(CODE_FILE);
  if (code && !meta.permissions.includes('code')) throw new FormatError(`It has ${CODE_FILE}, so ${META_FILE} has to say "permissions": ["code"].`);
  if (!code && meta.permissions.length > 0) throw new FormatError(`It asks for permissions but has no ${CODE_FILE} to use them.`);
  if (code && (files[CODE_FILE]?.length ?? 0) > PACK_LIMITS.codeBytes) throw new FormatError(`${CODE_FILE} is too big.`);
  if (!code) {
    const empty = description.cards.find((card) => !files[`${card.kind}.xml`]);
    if (empty) throw new FormatError(`It has no ${empty.kind}.xml, and no code to make that card.`);
  }
  const kinds = new Set(description.cards.map((card) => card.kind));
  for (const [name, text] of Object.entries(files)) {
    if (!name.endsWith('.xml') || name === LIST_FILE) continue;
    if (text.length > LIMITS.answerBytes) throw new FormatError(`${name} is too big for a card.`);
    check(name, text, kinds);
  }
  return { meta, description: { ...description, name: meta.name }, code };
}

const escape = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A pack that's one `<card>`, as the files a zip would have. Its `title` and `icon` name it in Add widget. */
export function singleCardFiles(xml: string): Record<string, string> {
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch (e) {
    throw new FormatError(e instanceof XmlError ? e.message : 'It couldn’t be read.');
  }
  if (root.name !== 'card') throw new FormatError('A card in one file starts with <card>. More than one card goes in a zip.');
  const title = words(root.attributes.get('title'), PACK_LIMITS.name);
  if (!title) throw new FormatError('<card> needs a title, such as <card version="3" title="Bin day">.');
  const icon = words(root.attributes.get('icon'), PACK_LIMITS.name);
  const version = root.attributes.get('version') ?? '1';
  const half = root.children.some((child) => child.name === 'half');
  return {
    [META_FILE]: JSON.stringify({ name: title }),
    [LIST_FILE]: `<cards version="${escape(version)}"><card kind="${SINGLE_KIND}" title="${escape(title)}"${icon ? ` icon="${escape(icon)}"` : ''}${half ? ' half="true"' : ''}/></cards>`,
    [`${SINGLE_KIND}.xml`]: xml,
  };
}

/** An AI often puts its answer in a code block, and it gets pasted with it. */
export const unfenced = (text: string): string => text.trim().replace(/^```[\w-]*\s*\n([\s\S]*?)\n```$/, '$1').trim();

/** The file that answers a question, when its code doesn't. `path`: "parcels", "parcels/page"…, "" for the list of cards. */
export function fileFor(path: string, request: { ask: string; page?: string }): string | null {
  if (!path) return LIST_FILE;
  const [kind, part] = path.split('/');
  switch (part) {
    case undefined:
      return `${kind}.xml`;
    case 'page':
      return request.page ? `${kind}/pages/${request.page}.xml` : null;
    case 'ataglance':
      return `${kind}/ataglance.xml`;
    case 'assistant':
      return request.ask === 'actions' ? `${kind}/assistant.xml` : null;
    default:
      return null;
  }
}

/**
 * The pack's code with one question put to it. Its `answer(path, request)` gives the XML, nothing to leave it to the files, or
 * `{ fetch: [...] }` to be asked again with what came back in `request.fetched`: the sandbox can't ask for anything itself.
 * The list of cards is never asked of code, so what a pack offers can be read without running it.
 */
export function codeScript(code: string, path: string, request: object): string {
  const json = JSON.stringify(JSON.stringify(request));
  return `${code}\n;(() => { const out = answer(${JSON.stringify(path)}, JSON.parse(${json})); return typeof out === 'string' ? out : out && out.fetch ? '\\u0001' + JSON.stringify(out.fetch) : ''; })()`;
}

export interface Fetch {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
}

export interface Fetched {
  url: string;
  /** 0: it couldn't be had, and `error` says why. */
  status: number;
  body: string;
  error?: string;
}

/** Headers that are the phone's to set, or that would carry who you are elsewhere. */
const OWN_HEADERS = /^(host|cookie|origin|referer|content-length|connection|proxy-.*|sec-.*)$/i;

/** What the code wants fetched, or null when its answer is its answer. Only `https`, and only the sites you were shown. */
export function fetchesIn(output: string, sites: string[]): Fetch[] | null {
  if (!output.startsWith('\u0001')) return null;
  const asked = JSON.parse(output.slice(1)) as unknown;
  if (!Array.isArray(asked) || asked.length === 0 || asked.length > PACK_LIMITS.fetches) throw new FormatError(`Its code has to ask for 1 to ${PACK_LIMITS.fetches} things at once.`);
  return asked.map((one: unknown) => {
    const { url, method = 'GET', headers = {}, body } = (typeof one === 'string' ? { url: one } : (one ?? {})) as Record<string, unknown>;
    let to: URL;
    try {
      to = new URL(String(url));
    } catch {
      throw new FormatError('Its code asked for something that isn’t a web address.');
    }
    if (to.protocol !== 'https:' || to.username || to.password || !sites.includes(to.host)) throw new FormatError(`Its code asked for ${to.host || 'an address'}, which isn’t one of its sites.`);
    if (method !== 'GET' && method !== 'POST') throw new FormatError('Its code can only GET or POST.');
    const sent = Object.fromEntries(Object.entries((headers ?? {}) as Record<string, unknown>).filter(([name]) => !OWN_HEADERS.test(name)).map(([name, value]) => [name, String(value)]));
    const text = method === 'POST' && typeof body === 'string' ? body : undefined;
    if (to.href.length + JSON.stringify(sent).length + (text?.length ?? 0) > PACK_LIMITS.sentBytes) throw new FormatError('Its code tried to send too much.');
    return { url: to.href, method, headers: sent, body: text };
  });
}

/** What running a pack's code needs from the phone. */
export interface PackHost {
  run: (script: string) => Promise<string>;
  fetchSite: (wanted: Fetch, most: number) => Promise<Fetched>;
}

/**
 * The pack's code, run as many times as it takes to have what it asked to be fetched. "" leaves the answer to its files.
 * `sites` are the ones you were shown, and nothing is fetched unless `online`.
 */
export async function answerFromCode(code: string, path: string, request: object, { sites, online }: { sites: string[]; online: boolean }, host: PackHost): Promise<string> {
  const fetched: Fetched[] = [];
  let room: number = PACK_LIMITS.fetchedBytes;
  for (let round = 0; ; round++) {
    const output = await host.run(codeScript(code, path, fetched.length ? { ...request, fetched } : request));
    const wanted = fetchesIn(output, sites);
    if (!wanted) return output;
    if (!online) throw new FormatError('This pack needs the internet, which is switched off for it. You can allow it in Settings → Cards & data → Card packs.');
    if (round === PACK_LIMITS.rounds) throw new FormatError('Its code kept asking for more.');
    // One at a time, so what's left of the room is known.
    for (const one of wanted) {
      const got = await host.fetchSite(one, room);
      room -= got.body.length;
      fetched.push(got);
    }
  }
}
