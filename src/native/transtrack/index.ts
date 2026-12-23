import TransTrackModule, { type FeedRead } from 'transtrack-module';

export type { FeedRead };

/**
 * Sole app-level entry point for the transtrack-module native calls - nothing
 * outside `src/native/**` should import `transtrack-module` directly.
 */
export function readFeed(path: string): Promise<FeedRead> {
  return TransTrackModule.read(path);
}

export function askToAct(action: string, id: string): Promise<FeedRead> {
  return TransTrackModule.act(action, id);
}

/** Something in TransTrack's feed changed. Returns how to stop listening. */
export function onFeedChanged(listener: () => void): () => void {
  const subscription = TransTrackModule.addListener('onFeedChanged', listener);
  return () => subscription.remove();
}

/** Opens a `transtrack://` link in TransTrack; with none, or one it can't open, the app itself. False when it isn't installed. */
export function openTransTrack(link: string | null = null): boolean {
  return (link !== null && TransTrackModule.open(link)) || TransTrackModule.open(null);
}
