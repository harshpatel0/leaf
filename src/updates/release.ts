import { REPO } from '@/consts/links';

/** What a release's leaf.json says. */
export interface LeafRelease {
  version: string;
  /** The oldest Android it runs on, by its API level. */
  minAndroid: number;
  /** Of the APK, in bytes. */
  size: number;
  url: string;
}

const VERSION = /^\d{1,4}(\.\d{1,4}){2}$/;
/** Nothing Leaf installs may come from anywhere else. */
const FROM = `${REPO}/releases/download/`;
const MOST_BYTES = 1024 ** 3;

/** Null when it isn't one. */
export function readRelease(said: unknown, from = FROM): LeafRelease | null {
  if (typeof said !== 'object' || said === null) return null;
  const { version, minAndroid, size, url } = said as Record<string, unknown>;
  if (typeof version !== 'string' || !VERSION.test(version)) return null;
  if (typeof minAndroid !== 'number' || !Number.isInteger(minAndroid) || minAndroid < 1) return null;
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0 || size > MOST_BYTES) return null;
  if (typeof url !== 'string' || !url.startsWith(from) || !url.endsWith('.apk') || /[?#\s]|\.\./.test(url)) return null;
  return { version, minAndroid, size, url };
}

/** Where releases are looked for in someone's own `folder` (updates.ts), and how the APK's address has to start. */
export function ownPlace(folder: string): { newest: string; from: string } {
  const at = folder.replace(/\/+$/, '');
  // GitHub's address for the latest release leads to files that are under each release's own tag.
  return { newest: `${at}/leaf.json`, from: at.replace(/\/latest\/download$/, '/download') + '/' };
}

/** Whether `version` came after `than`. */
export function isNewer(version: string, than: string): boolean {
  const [a, b] = [version, than].map((v) => v.split('.').map((part) => Number.parseInt(part, 10) || 0));
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return false;
}
