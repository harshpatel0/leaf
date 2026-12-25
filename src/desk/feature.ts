import type { DeskPermission, FromDesk, ToDesk } from '@/desk/format';

export type Send = (message: ToDesk) => boolean;

/** What came with a message from a computer. */
export interface Asker {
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
