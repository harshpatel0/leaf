import type { AssistantEntity, AssistantUnderstanding } from 'assistant-module';

export type { AssistantEntity, AssistantMatch, AssistantUnderstanding } from 'assistant-module';

type Engine = { understand(question: string, entitiesJson: string): string };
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
