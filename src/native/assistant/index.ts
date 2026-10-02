import type { AssistantEntity, AssistantUnderstanding } from 'assistant-module';

export type { AssistantEntity, AssistantMatch, AssistantUnderstanding } from 'assistant-module';

type Engine = {
  understand(question: string, entitiesJson: string): string;
  // Newer builds only.
  embeddingState?(): string;
  enableEmbedding?(): boolean;
  disableEmbedding?(): boolean;
};
let engine: Engine | null | undefined;

/** The on-phone engine, or null when this build of Leaf doesn't have it (it's loaded the first time it's needed). */
function load(): Engine | null {
  if (engine === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      engine = (require('assistant-module') as { default: Engine }).default;
    } catch {
      engine = null;
    }
  }
  return engine;
}

export const assistantAvailable = () => load() !== null;

/**
 * Sole app-level entry point for assistant-module: which of a fixed list of intents a question is, and which of
 * `entities` it names. Runs on the phone with no network; null when the engine isn't in this build.
 */
export function understand(question: string, entities: AssistantEntity[]): AssistantUnderstanding | null {
  const native = load();
  if (!native) return null;
  try {
    return JSON.parse(native.understand(question, JSON.stringify(entities))) as AssistantUnderstanding;
  } catch {
    return null;
  }
}

/** What this build and phone have of the optional embedding model. */
export interface EmbeddingState {
  /** Size of the model the app carries, in bytes (0: this build has none). */
  shippedBytes: number;
  /** Unpacked to the phone's storage. */
  unpacked: boolean;
  /** Loaded and in use. */
  loaded: boolean;
}

export function embeddingState(): EmbeddingState | null {
  const native = load();
  if (!native?.embeddingState) return null;
  try {
    const state = JSON.parse(native.embeddingState()) as { shipped: number; unpacked: boolean; loaded: boolean };
    return { shippedBytes: state.shipped, unpacked: state.unpacked, loaded: state.loaded };
  } catch {
    return null;
  }
}

/** Switches the embedding model on (unpacking it from the app) or off (deleting the unpacked copy). True when it ended up as asked. */
export function setEmbeddingModel(on: boolean): boolean {
  const native = load();
  try {
    if (on) return native?.enableEmbedding?.() === true;
    native?.disableEmbedding?.();
    return true;
  } catch {
    return false;
  }
}

/** What was last asked of the model in this session, so a question doesn't ask the native side again. */
let wanted: boolean | null = null;

/** Makes the model match the setting: loaded when it's wanted (once per session, and again if the setting changes), dropped when it's not. */
export function syncEmbedding(want: boolean): void {
  if (wanted === want) return;
  wanted = want;
  if (want || embeddingState()?.loaded) setEmbeddingModel(want);
}
