import { NativeModule, requireNativeModule } from 'expo';

import type { DictionaryEvents, DictionaryHit, PackStatus, RemoteInfo } from './DictionaryModule.types';

declare class DictionaryModule extends NativeModule<DictionaryEvents> {
  /** Every downloaded pack. */
  getPacks(): Promise<PackStatus[]>;
  /** Size and date of a pack's source file on the server (a HEAD request; nothing is downloaded). */
  remoteInfo(url: string): Promise<RemoteInfo>;
  /** Downloads the source file, builds the pack from it, then deletes the source. Reports `onProgress`. Replaces an older pack of the same language. */
  install(language: string, url: string): Promise<PackStatus>;
  /** Stops an install under way (the half-done files go). */
  cancel(language: string): void;
  /** Deletes a pack. */
  remove(language: string): Promise<void>;
  /** Looks a word up in a pack: the word itself, its romanisation, or English meanings. */
  search(language: string, query: string, limit: number): Promise<DictionaryHit[]>;
  /** A word to learn, the same for the same `seed` (the day, say). Explicit (vulgar, offensive) words are left out unless `allowExplicit`. Null when there's none. */
  pick(language: string, seed: number, allowExplicit: boolean): Promise<DictionaryHit | null>;
}

export default requireNativeModule<DictionaryModule>('DictionaryModule');
