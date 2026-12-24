import { create } from 'zustand';

import { cancelInstall, installPack, listPacks, onProgress, remoteInfo, removePack, type PackStatus } from '@/native/dictionary';

/** Where a language's dictionary is downloaded from: kaikki.org's extract of Wiktionary. */
export const packUrl = (name: string) => {
  const encoded = encodeURIComponent(name.trim());
  return `https://kaikki.org/dictionary/${encoded}/kaikki.org-dictionary-${encoded}.jsonl`;
};

export { labelOf, LANGUAGES, type DictLanguage } from '@/root/widgets/dictionary/languages';

export interface Install {
  phase: 'download' | 'build' | 'starting';
  done: number;
  total: number;
}

interface PackState {
  packs: PackStatus[];
  /** Language → what it's doing now. */
  installing: Record<string, Install>;
  errors: Record<string, string>;
  /** Language → a newer source exists on the server. */
  updates: Record<string, boolean>;
}

export const usePackStore = create<PackState>()(() => ({ packs: [], installing: {}, errors: {}, updates: {} }));

const set = usePackStore.setState;

onProgress((e) => {
  set((s) => (s.installing[e.language] ? { installing: { ...s.installing, [e.language]: { phase: e.phase, done: e.done, total: e.total } } } : s));
});

export async function refreshPacks(): Promise<void> {
  set({ packs: await listPacks() });
}

/** A language's whole Wiktionary can be hundreds of MB: its size is asked first (one small HEAD request). */
export async function sizeOf(name: string): Promise<{ bytes: number; modified: string }> {
  return remoteInfo(packUrl(name));
}

/** Downloads and builds a language's dictionary (or updates it). Progress shows in `installing`. */
export async function install(name: string): Promise<void> {
  if (usePackStore.getState().installing[name]) return;
  set((s) => ({ installing: { ...s.installing, [name]: { phase: 'starting', done: 0, total: -1 } }, errors: { ...s.errors, [name]: '' } }));
  try {
    await installPack(name, packUrl(name));
    set((s) => ({ updates: { ...s.updates, [name]: false } }));
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Couldn’t download it';
    if (!/Cancelled/.test(message)) set((s) => ({ errors: { ...s.errors, [name]: message } }));
  } finally {
    set((s) => ({ installing: Object.fromEntries(Object.entries(s.installing).filter(([k]) => k !== name)) }));
    await refreshPacks();
  }
}

export function cancel(name: string) {
  cancelInstall(name);
}

export async function remove(name: string): Promise<void> {
  await removePack(name).catch(() => {});
  set((s) => ({ updates: { ...s.updates, [name]: false } }));
  await refreshPacks();
}

/** Asks the server (one small HEAD request) whether a downloaded pack's source has changed; null when it couldn't be asked. */
export async function checkUpdate(pack: PackStatus): Promise<boolean | null> {
  try {
    const info = await sizeOf(pack.language);
    const newer = (!!info.modified && info.modified !== pack.sourceModified) || (!info.modified && info.bytes > 0 && info.bytes !== pack.sourceBytes);
    set((s) => ({ updates: { ...s.updates, [pack.language]: newer } }));
    return newer;
  } catch {
    return null;
  }
}

export const formatBytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
