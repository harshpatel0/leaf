/** An access key: whose it is by the server's own name for them, then 256 random bits. */
export const ACCESS_KEY = /^leaf1_([a-z0-9-]{1,32})_([A-Za-z0-9_-]{43})$/;

/** The server's own name for whose key it is. Null: that isn't a key. */
export const keyIdOf = (key: string): string | null => ACCESS_KEY.exec(key)?.[1] ?? null;

/** IPv4 ranges that never leave a home network or a tailnet: first address, and how many leading bits count. */
const PRIVATE: [number[], number][] = [
  [[10, 0, 0, 0], 8],
  [[172, 16, 0, 0], 12],
  [[192, 168, 0, 0], 16],
  // Tailscale's own (100.64.0.0/10).
  [[100, 64, 0, 0], 10],
];

const toNumber = (parts: number[]) => parts.reduce((sum, part) => sum * 256 + part, 0);

/** An address like 192.168.1.20 or 100.x.y.z: a plain IP on the home network or Tailscale. */
function isPrivateIp(host: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split('.').map(Number);
    if (parts.some((part) => part > 255)) return false;
    const ip = toNumber(parts);
    return PRIVATE.some(([start, bits]) => Math.floor(ip / 2 ** (32 - bits)) === Math.floor(toNumber(start) / 2 ** (32 - bits)));
  }
  // IPv6: unique local addresses (fc00::/7), which Tailscale's are too.
  return /^\[f[cd][0-9a-f]{2}:[0-9a-f:]*\]$/i.test(host);
}

/**
 * Whether a host is on your own network, the only place plain http is allowed: a private IP, a `.local` name, a Tailscale name,
 * or a bare name ("homeserver"), which only a home router or Tailscale can answer for.
 */
export function isLocalHost(host: string): boolean {
  const name = host.toLowerCase().replace(/\.$/, '');
  return isPrivateIp(name) || name.endsWith('.local') || name.endsWith('.ts.net') || /^[a-z][a-z0-9-]*$/.test(name);
}

const HTTP_OFF = 'That’s an http address. To use one, switch on Allow http in Settings → Backup & advanced.';

/** Why a server can't be asked, or null when it can. Checked again before every request, not only when it's added. */
export function addressProblem(url: URL, allowHttp: boolean): string | null {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'That isn’t a web address.';
  if (!url.hostname) return 'That isn’t an address.';
  if (url.username || url.password) return 'An address can’t have a name or password in it.';
  if (url.protocol === 'https:') return null;
  if (!isLocalHost(url.hostname)) return 'http only works on your home network or Tailscale. Anywhere else has to be https.';
  return allowHttp ? null : HTTP_OFF;
}

/** The address of a server of cards, checked: what to ask, or why it can't be. */
export function checkAddress(typed: string, allowHttp: boolean): { url: string; key: string | null; problem: null } | { url: null; problem: string } {
  // An access key can come along after a #, so there's one thing to paste. That part of an address is never sent.
  const [text, after = ''] = typed.trim().split('#', 2);
  if (!text) return { url: null, problem: 'Type the address of a server.' };
  try {
    let url: URL;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) url = new URL(text);
    else {
      url = new URL(`https://${text}`);
      // Typed without either: almost nothing on a home network has https, but Tailscale's full names can.
      if (isLocalHost(url.hostname) && !url.hostname.endsWith('.ts.net')) url = new URL(`http://${text}`);
    }
    const problem = addressProblem(url, allowHttp);
    if (problem) return { url: null, problem };
    return { url: url.href, key: keyIdOf(after) ? after : null, problem: null };
  } catch {
    return { url: null, problem: 'That isn’t an address.' };
  }
}

/** What a card can be asked for besides itself. */
export type CardPart = 'assistant' | 'ataglance' | 'data' | 'page' | 'more' | 'options';

/** Where one of a server's cards is asked for: `https://x/cards?a=b`, "disk", "ataglance" → `https://x/cards/disk/ataglance?a=b`. */
export function routeOf(server: string, kind: string, part?: CardPart): string {
  const url = new URL(server);
  url.pathname = [url.pathname.replace(/\/+$/, ''), kind, ...(part ? [part] : [])].join('/');
  return url.href;
}

/** Where a picture is, or null when it isn't on the card's own server. `src` may be just a path. */
export function imageUrl(server: string, src: string): string | null {
  try {
    const home = new URL(server);
    const url = new URL(src, home);
    return url.protocol === home.protocol && url.host === home.host && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** An app as a source of cards. */
export const appUrl = (packageName: string) => `app://${packageName}`;
export const isAppUrl = (url: string) => url.startsWith('app://');

/** A card pack as a source of cards (packs.ts). */
export const packUrl = (folder: string) => `pack://${folder}`;
export const isPackUrl = (url: string) => url.startsWith('pack://');

export const isHttp = (url: string) => /^http:/i.test(url);

/** The server's name as it's always shown on its cards, port included when it's an unusual one. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
