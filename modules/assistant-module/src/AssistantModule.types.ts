/** Something the app can name: a card, a to-do list, a station. */
export interface AssistantEntity {
  kind: string;
  id: string;
  /** The ways it may be called. */
  names: string[];
}

/** A name found in the question. */
export interface AssistantMatch {
  kind: string;
  id: string;
  name: string;
  /** 0 to 1: how closely the question's words matched the name. */
  score: number;
}

/** What the question is: one of a fixed list of intents, or "unknown". Never any text of its own. */
export interface AssistantUnderstanding {
  intent: string;
  /** 0 to 1. */
  confidence: number;
  /** The names the question mentioned, best first. */
  matches: AssistantMatch[];
  /** Who decided: the plain word-matching, or the optional embedding model (older builds: absent). */
  via?: 'rules' | 'embedding';
  /** Other intents the embedding model thought likely, best first (older builds: absent). */
  alternatives?: { intent: string; probability: number }[];
}
