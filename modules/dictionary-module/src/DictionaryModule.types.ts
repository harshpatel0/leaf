/** One downloaded dictionary (a language pack built from Wiktionary's data, via kaikki.org). */
export interface PackStatus {
  /** The name kaikki.org uses: "Swahili". */
  language: string;
  /** Entries in the pack. */
  words: number;
  /** Size of the pack on disk. */
  bytes: number;
  /** When it was built (epoch ms). */
  builtAt: number;
  /** The source file's Last-Modified header when it was downloaded (to tell whether a newer one exists). */
  sourceModified: string;
  /** The source file's size when downloaded. */
  sourceBytes: number;
}

/** What the server says about a pack's source file. */
export interface RemoteInfo {
  bytes: number;
  modified: string;
}

/** Progress of a download + build: bytes done of `total` (-1 when unknown), per phase. */
export interface DictionaryProgress {
  language: string;
  phase: 'download' | 'build';
  done: number;
  total: number;
}

/** One lookup result. */
export interface DictionaryHit {
  /** The word in the language. */
  word: string;
  /** "noun", "verb", "adj"... */
  pos: string;
  /** Latin-letter spelling for languages that use another script ("" when there isn't one). */
  roman: string;
  /** How it's said, IPA ("" when unknown). */
  ipa: string;
  /** The sense, in English, with its context in brackets: "(of temperature) having a high temperature". */
  gloss: string;
  /** `word`: you typed the word itself; `meaning`: you typed English and its meaning matched. */
  matched: 'word' | 'meaning';
  /** The word's other senses (English), not shown first. */
  more: string[];
}

export type DictionaryEvents = {
  onProgress: (event: DictionaryProgress) => void;
};
