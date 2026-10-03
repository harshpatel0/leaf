import { useUiStore } from '@/data/uiStore';

/**
 * The switches under Settings → Root that Leaf Assistant can turn on and off ("make cards compact", "hide the pinned strip").
 * Plain data and matching: each setting has the words people use for it; nothing is guessed.
 */
export interface RootSetting {
  id: string;
  /** What Settings calls it. */
  label: string;
  /** Ways to name it (lower case); the longest one found in the question wins. */
  words: string[];
  get: () => boolean;
  set: (on: boolean) => void;
}

const ui = () => useUiStore.getState();

export const ROOT_SETTINGS: RootSetting[] = [
  { id: 'pinnedStripOnRoot', label: 'Keep pinned cards on screen', words: ['pinned strip', 'pinned cards on screen', 'keep pinned cards', 'pinned strip on root', 'strip on root'], get: () => ui().pinnedStripOnRoot, set: (on) => ui().setPinnedStripOnRoot(on) },
  { id: 'slimPinned', label: 'Slim pinned cards', words: ['slim pinned cards', 'slim pinned', 'slim strip', 'slim pinned strip', 'thin pinned cards'], get: () => ui().slimPinned, set: (on) => ui().setSlimPinned(on) },
  { id: 'jumpPinnedLook', label: 'Pinned cards in the flyout menu', words: ['flyout menu', 'flyout', 'cards menu', 'jump menu', 'pinned cards in the menu'], get: () => ui().jumpPinnedLook, set: (on) => ui().setJumpPinnedLook(on) },
  { id: 'compactCards', label: 'Compact cards', words: ['compact cards', 'compact root', 'compact mode', 'compact', 'smaller cards', 'dense cards'], get: () => ui().compactCards, set: (on) => ui().setCompactCards(on) },
  { id: 'ownLiveUpdates', label: 'Live notifications for running cards', words: ['live notifications', 'live updates', 'ongoing notifications', 'running card notifications', 'live notification'], get: () => ui().ownLiveUpdates, set: (on) => ui().setOwnLiveUpdates(on) },
  { id: 'showPinnedInRoot', label: 'Show pinned widgets in Root', words: ['pinned widgets in root', 'pinned in root', 'pinned widgets', 'pinned cards in the feed'], get: () => ui().showPinnedInRoot, set: (on) => ui().setShowPinnedInRoot(on) },
  { id: 'autoPinLive', label: 'Automatically pin live notifications', words: ['automatically pin live notifications', 'auto pin live', 'auto pin', 'pin live notifications', 'automatically pin'], get: () => ui().autoPinLive, set: (on) => ui().setAutoPinLive(on) },
  { id: 'progressAsLive', label: 'Progress bars as live notifications', words: ['progress bars', 'progress bar notifications', 'progress notifications', 'downloads as live'], get: () => ui().progressAsLive, set: (on) => ui().setProgressAsLive(on) },
];

const plain = (s: string) => ` ${s.toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** The setting a phrase names ("the pinned strip", "compact cards"), or null. The longest of its words in the phrase wins. */
export function findSetting(phrase: string): RootSetting | null {
  const text = plain(phrase);
  let best: RootSetting | null = null;
  let bestLength = 0;
  for (const setting of ROOT_SETTINGS) {
    for (const word of setting.words) {
      if (text.includes(plain(word)) && word.length > bestLength) {
        best = setting;
        bestLength = word.length;
      }
    }
  }
  return best;
}
