import { toast } from '@/ui/toast';

/** Whether a request failed because it never got there (no connection, no such host), rather than the service saying no. */
export function neverGotOnline(error: unknown): boolean {
  // Expo's fetch puts this in front of everything that isn't an answer; React Native's own says the other.
  return error instanceof Error && /^fetch failed|^network request failed/i.test(error.message) && !/abort|cancel/i.test(error.message);
}

/** Something looked up for a command. When that fails it says so, and there's nothing to go on with. */
export async function online<T>(asked: Promise<T>): Promise<T | null> {
  try {
    return await asked;
  } catch (e) {
    toast(lookupFailed(e));
    return null;
  }
}

/** What to say when a command's lookup fails. */
export const lookupFailed = (e: unknown) => (neverGotOnline(e) ? 'Leaf couldn’t get online. Try that again once you’re connected' : 'That lookup didn’t work. Try again in a moment');
