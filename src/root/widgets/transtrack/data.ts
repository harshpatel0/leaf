/** All a TransTrack card keeps: which journey it's for. The journeys themselves are TransTrack's. */
export interface TransTrackData {
  /** A journey's id; none: the first. */
  journey?: string;
  /** Pinned: the stop you moved along to, and the one you were nearest to then (it holds until that changes). */
  pin?: string;
  pinFor?: string;
}

/** How often text that counts down is redrawn while in view. */
export const TEXT_TICK_MS = 5_000;
