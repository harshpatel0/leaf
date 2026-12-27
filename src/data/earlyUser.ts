import { mmkvStorage } from '@/data/storage';

/** Named as the other saved things are, so it goes in a backup and comes back from one (storage.ts). */
const NAME = 'canopy.earlyUser.v1';

/**
 * Notes, once, that Leaf was here before it had anything to pay for: whoever has this is to get that for free. It's only when this Leaf was
 * first opened, and never leaves the phone by itself. The first release with something to pay for has to stop calling this, and go on reading it.
 */
export function markEarlyUser(): void {
  if (mmkvStorage.getItem(NAME) === null) mmkvStorage.setItem(NAME, JSON.stringify({ since: Date.now() }));
}
