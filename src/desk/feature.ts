import type { DeskPermission, DeskQuestions, FromDesk, ToDesk } from '@/desk/format';
import { AskError } from '@/external/question';

export type Send = (message: ToDesk) => boolean;

/** What came with a message from a computer. */
export interface Asker {
  /** Which computer. */
  id: string;
  /** Answers that computer. */
  send: Send;
  /** Sends every computer what it lacks right now, so an answer can't arrive before what it's about. */
  flush: () => void;
  /** What that computer is allowed. */
  may: DeskPermission[];
}

type Handlers = { [T in FromDesk['t']]?: (message: Extract<FromDesk, { t: T }>, asker: Asker) => void };

/**
 * One thing LeafDesk does. A new one is a file here in features/, listed in features/index.ts, with its messages in
 * format.ts. It never deals with connections or permissions: src/desk/sync.ts does that for all of them.
 */
export interface DeskFeature {
  /** Only for computers allowed this. Without it, for all of them. */
  permission?: DeskPermission;
  /** Runs while at least one computer that may use this is connected. Call `changed` when there's something to send; return how to stop. */
  watch?: (changed: () => void) => () => void;
  /** For each computer that connects: returns what sends it anything it doesn't have yet, called after every change. */
  join?: (send: Send, may: () => DeskPermission[]) => () => void;
  /** Messages from computers. One that isn't allowed goes to `refuse` instead. */
  hear?: Handlers;
  refuse?: Handlers;
}

type Answers = { [Q in keyof DeskQuestions]?: (asked: DeskQuestions[Q]['with'], asker: Asker) => Promise<DeskQuestions[Q]['gives']> | DeskQuestions[Q]['gives'] };

/** `hear.ask` for the questions given, leaving the rest to other features. Throw an AskError with words for a person to say no. */
export function answering(answers: Answers): NonNullable<Handlers['ask']> {
  return async (asked, asker) => {
    if (!Object.hasOwn(answers, asked.what)) return;
    // Each answer takes its own question, which is the one looked up here.
    const answer = answers[asked.what] as (asked: unknown, asker: Asker) => unknown;
    let said: ToDesk;
    try {
      said = { t: 'reply', id: asked.id, ok: true, value: await answer(asked, asker) };
    } catch (e) {
      said = { t: 'reply', id: asked.id, ok: false, ...(e instanceof AskError ? { message: e.message, waitMs: e.waitMs || undefined } : { message: 'Your phone couldn’t do that' }) };
    }
    // What it changed goes first.
    asker.flush();
    asker.send(said);
  };
}

export const LOOK_ONLY = 'This computer can only look. You can change that in Leaf’s settings';
