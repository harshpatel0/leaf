import { onFeedChanged, readFeed, type FeedRead } from '@/native/transtrack';
import { FEED_VERSION, type FeedHead } from '@/transtrack/feed';

/** Why TransTrack gave no answer: the native reader's reasons, its feed being newer than this Leaf, or sharing switched off. */
export type FeedProblem = Exclude<FeedRead['state'], 'ok'> | 'newer' | 'off';

export type FeedResult<T> = { answer: T; problem: null } | { answer: null; problem: FeedProblem };

const failed = { answer: null, problem: 'failed' } as const;

/** One read of the feed. Never throws. */
export async function readAnswer<T extends FeedHead>(path: string): Promise<FeedResult<T>> {
  const { state, json } = await readFeed(path).catch((): FeedRead => ({ state: 'failed', json: null }));
  if (state !== 'ok') return { answer: null, problem: state };
  try {
    const answer = JSON.parse(json ?? '') as T;
    if (typeof answer?.version !== 'number') return failed;
    if (answer.version > FEED_VERSION) return { answer: null, problem: 'newer' };
    if (answer.status === 'off') return { answer: null, problem: 'off' };
    return { answer, problem: null };
  } catch {
    return failed;
  }
}

/** A stop nobody follows takes TransTrack a few seconds the first time. */
const WAIT_MS = 15_000;
/** Read again this often while it's working, in case its "changed" signal is missed. */
const AGAIN_MS = 2_000;

/** A question to TransTrack: reads, and while it's still `loading`, waits for it to finish. */
export async function askTransTrack<T extends FeedHead>(path: string): Promise<FeedResult<T>> {
  const until = Date.now() + WAIT_MS;
  let wake: (() => void) | null = null;
  const stop = onFeedChanged(() => wake?.());
  try {
    for (;;) {
      const result = await readAnswer<T>(path);
      if (result.answer?.status !== 'loading' || Date.now() >= until) return result;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, AGAIN_MS);
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      wake = null;
    }
  } finally {
    stop();
  }
}

/** What to tell someone when TransTrack can't answer. */
export const PROBLEM_TEXT: Record<FeedProblem, string> = {
  missing: 'TransTrack isn’t installed. Leaf gets its trains and buses from it.',
  old: 'This TransTrack is too old to share with Leaf. Update it.',
  refused: 'This TransTrack and Leaf aren’t from the same place, so they can’t share.',
  failed: 'TransTrack didn’t answer.',
  newer: 'TransTrack is newer than this Leaf. Update Leaf.',
  off: 'Sharing with Leaf is switched off in TransTrack’s settings.',
};
