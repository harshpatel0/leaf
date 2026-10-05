import DictionaryModule, { type DictionaryHit, type DictionaryProgress, type PackStatus, type RemoteInfo } from 'dictionary-module';

export type { DictionaryHit, DictionaryProgress, PackStatus, RemoteInfo };

/**
 * Sole app-level entry point for dictionary-module - offline dictionaries built from Wiktionary's data, downloaded,
 * indexed and searched on the phone. Nothing outside `src/native/**` should import `dictionary-module` directly.
 */
export const listPacks = (): Promise<PackStatus[]> => DictionaryModule.getPacks().catch(() => []);

export const remoteInfo = (url: string): Promise<RemoteInfo> => DictionaryModule.remoteInfo(url);

/** Downloads, builds and installs a pack (replacing the one there). Reports progress through `onProgress`. */
export const installPack = (language: string, url: string): Promise<PackStatus> => DictionaryModule.install(language, url);

export const cancelInstall = (language: string): void => DictionaryModule.cancel(language);

export const removePack = (language: string): Promise<void> => DictionaryModule.remove(language);

export const searchPack = (language: string, query: string, limit = 30): Promise<DictionaryHit[]> =>
  DictionaryModule.search(language, query, limit).catch(() => []);

export const pickWord = (language: string, seed: number, allowExplicit = false): Promise<DictionaryHit | null> =>
  DictionaryModule.pick(language, seed, allowExplicit).catch(() => null);

/** Download / build progress for any pack. Returns how to stop listening. */
export function onProgress(listener: (event: DictionaryProgress) => void): () => void {
  const subscription = DictionaryModule.addListener('onProgress', listener);
  return () => subscription.remove();
}
