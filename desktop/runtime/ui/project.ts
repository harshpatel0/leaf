/**
 * What you're trying, and how it answers: a server, or a card pack (one XML file, a zip or its folder). A pack is checked and
 * answered by Leaf's own packFormat.ts, as src/external/packs.ts does on the phone; a server is asked as carry.ts asks it.
 */
import { addressProblem, imageUrl, routeOf } from '@/external/address';
import { LIMITS, parseDescription, type CardInfo } from '@/external/format';
import { answerFromCode, CODE_FILE, fileFor, PACK_LIMITS, readPack, singleCardFiles, unfenced, wrapperOf, type Fetch, type Fetched, type Pack } from '@/external/packFormat';
import { AskError, checkStatus, hello, type LeafRequest, type Route } from '@/external/question';

import { host, type Answered, type Read } from './host';

export interface ServerProject {
  type: 'server';
  url: string;
  name: string;
  cards: CardInfo[];
}

export interface PackProject {
  type: 'pack';
  name: string;
  cards: CardInfo[];
  pack: Pack;
  files: Record<string, string>;
  pictures: Record<string, string>;
  /** Things Leaf would turn down that are let through here, so you can keep going. */
  warnings: string[];
}

export type Project = ServerProject | PackProject;

/** What a pack is allowed, as on the phone: nothing until you say. */
export interface Allowed {
  code: boolean;
  internet: boolean;
}

/** 'slow' waits before answering. 'offline' is a phone with no signal: a pack still has its files. */
export type Network = 'normal' | 'slow' | 'offline';

const decode = (base64: string): string => new TextDecoder().decode(Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0)));

/** This computer. A phone couldn't reach a server there, but it's where one is while you're writing it. */
const isHere = (host: string): boolean => host === 'localhost' || host === '[::1]' || /^127(\.\d+){3}$/.test(host);

async function request(url: string, body: string, most: number): Promise<string> {
  const to = new URL(url);
  const problem = isHere(to.hostname) ? null : addressProblem(to, true);
  if (problem) throw new AskError(problem);
  const answer: Answered = await host.ask(url, 'POST', { Accept: 'application/xml, text/xml', 'Content-Type': 'application/json' }, body, most).catch((e: unknown) => {
    throw new AskError(e instanceof Error ? e.message : String(e));
  });
  const headers: Record<string, string | null> = { location: answer.location, 'retry-after': answer.retryAfter };
  checkStatus({ status: answer.status, ok: answer.status >= 200 && answer.status < 300, headers: { get: (name) => headers[name] ?? null } }, url, false);
  if (answer.body === null) throw new AskError('The server’s answer is too big for a card.');
  return decode(answer.body);
}

export async function openServer(address: string): Promise<ServerProject> {
  let url: string;
  try {
    url = new URL(/:\/\//.test(address) ? address.trim() : `http://${address.trim()}`).href;
  } catch {
    throw new AskError('That isn’t an address.');
  }
  const { name, cards } = parseDescription(await request(url, JSON.stringify({ ...hello(), ask: 'describe' }), LIMITS.answerBytes));
  return { type: 'server', url, name: name ?? new URL(url).host, cards };
}

/** One card's XML. Leaf wants a title to add it by; one that hasn't got it yet is given one, and told. */
export function openText(xml: string): PackProject {
  let text = unfenced(xml);
  const warnings: string[] = [];
  const untitled = /^(\s*(?:<\?[\s\S]*?\?>\s*|<!--[\s\S]*?-->\s*)*)<card(?![^>]*\stitle\s*=)/;
  if (untitled.test(text)) {
    text = text.replace(untitled, '$1<card title="My card"');
    warnings.push('Leaf needs a title on <card> to add it as a file, such as <card version="3" title="Bin day">.');
  }
  return packOf(singleCardFiles(text), {}, warnings);
}

export function packOf(files: Record<string, string>, pictures: Record<string, string>, warnings: string[] = [], names = [...Object.keys(files), ...Object.keys(pictures)]): PackProject {
  const pack = readPack(names, files);
  return { type: 'pack', name: pack.meta.name, cards: pack.description.cards, pack, files, pictures, warnings };
}

export function openRead(read: Read): PackProject {
  if (read.type === 'xml') return openText(read.text);
  // A folder around it in the zip is taken off.
  const wrapper = wrapperOf(read.names);
  const strip = (all: Record<string, string>) => Object.fromEntries(Object.entries(all).map(([name, value]) => [name.slice(wrapper.length), value]));
  return packOf(strip(read.files), strip(read.pictures), [], read.names.map((name) => name.slice(wrapper.length)));
}

export interface Asking {
  allowed: Allowed;
  network: Network;
  /** What the code wrote to `console`. */
  logged: (lines: string[]) => void;
  /** A site the code had fetched. */
  fetched: (url: string, status: number, error?: string) => void;
}

const OFFLINE = 'Couldn’t reach the server.';

async function fetchSite({ url, method, headers, body }: Fetch, most: number, { network, fetched }: Asking): Promise<Fetched> {
  const done = (status: number, text: string, error?: string): Fetched => {
    fetched(url, status, error);
    return { url, status, body: text, ...(error ? { error } : null) };
  };
  if (network === 'offline') return done(0, '', 'Couldn’t reach it.');
  try {
    const answer = await host.ask(url, method, { Accept: '*/*', ...headers }, body ?? null, most);
    return answer.body === null ? done(0, '', 'That answer is too big for a pack.') : done(answer.status, decode(answer.body));
  } catch (e) {
    return done(0, '', e instanceof Error ? e.message : String(e));
  }
}

async function askPack({ pack, files }: PackProject, path: string, req: LeafRequest, asking: Asking): Promise<string> {
  if (path && pack.code && asking.allowed.code) {
    const run = async (script: string) => {
      const { output, logged } = await host.runCode(script, LIMITS.answerBytes).catch((e: unknown) => {
        throw new AskError(e instanceof Error ? e.message : String(e));
      });
      if (logged.length) asking.logged(logged);
      return output;
    };
    const answer = await answerFromCode(files[CODE_FILE], path, req, { sites: pack.meta.sites, online: asking.allowed.internet }, { run, fetchSite: (wanted, most) => fetchSite(wanted, most, asking) });
    if (answer) return answer;
  }
  const name = fileFor(path, req as { ask: string; page?: string });
  if (name && !name.split('/').some((part) => part === '' || part.startsWith('.')) && Object.hasOwn(files, name)) return files[name];
  if (pack.code && !asking.allowed.code) throw new AskError('This pack’s code is switched off. Switch on “Run its code”.');
  throw new AskError('The pack has nothing for this.');
}

/** Asks what you're trying one thing, and gives the XML it answers with. */
export async function answer(project: Project, route: Route | null, req: LeafRequest, asking: Asking): Promise<string> {
  if (asking.network === 'slow') await new Promise((done) => setTimeout(done, 4000));
  if (project.type === 'pack') return askPack(project, route?.filter(Boolean).join('/') ?? '', req, asking);
  if (asking.network === 'offline') throw new AskError(OFFLINE);
  return request(route ? routeOf(project.url, ...route) : project.url, JSON.stringify(req), LIMITS.answerBytes);
}

const KINDS: [start: string, type: string][] = [['iVBORw0KGgo', 'png'], ['/9j/', 'jpeg'], ['R0lGOD', 'gif'], ['UklGR', 'webp']];
const asPicture = (base64: string | null | undefined): string | null => {
  const kind = base64 && KINDS.find(([start]) => base64.startsWith(start));
  return kind ? `data:image/${kind[1]};base64,${base64}` : null;
};
/** Of a base64 text, how many bytes it holds. */
const size = (base64: string) => (base64.length / 4) * 3;

export async function picture(project: Project, src: string, network: Network): Promise<string | null> {
  if (project.type === 'pack') {
    const name = src.replace(/^\/+/, '');
    const data = Object.hasOwn(project.pictures, name) ? project.pictures[name] : null;
    return data && size(data) <= Math.min(LIMITS.imageBytes, PACK_LIMITS.bytes) ? asPicture(data) : null;
  }
  const url = imageUrl(project.url, src);
  if (!url || network === 'offline') return null;
  const got = await host.ask(url, 'GET', { Accept: 'image/png, image/jpeg, image/webp, image/gif' }, null, LIMITS.imageBytes).catch(() => null);
  return got && got.status >= 200 && got.status < 300 ? asPicture(got.body) : null;
}
