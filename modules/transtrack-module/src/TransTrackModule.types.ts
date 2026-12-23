/**
 * How reading TransTrack's feed went:
 * - `missing`: TransTrack isn't installed.
 * - `old`: it's installed, but from before it had a feed.
 * - `refused`: it isn't signed like this Leaf (a debug build of either one), so neither trusts the other.
 * - `failed`: it didn't answer.
 */
export interface FeedRead {
  state: 'ok' | 'missing' | 'old' | 'refused' | 'failed';
  json: string | null;
}

export type TransTrackModuleEvents = {
  /** Something in the feed changed: read again. */
  onFeedChanged: () => void;
};
