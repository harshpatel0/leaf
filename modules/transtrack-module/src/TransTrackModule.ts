import { NativeModule, requireNativeModule } from 'expo';

import type { FeedRead, TransTrackModuleEvents } from './TransTrackModule.types';

declare class TransTrackModule extends NativeModule<TransTrackModuleEvents> {
  /** Reads one address of the feed ("journeys", "search?q=claremont"). Never rejects. */
  read(path: string): Promise<FeedRead>;
  /** Asks TransTrack to do something (src/transtrack/feed.ts: FeedAction). Never rejects. */
  act(action: string, id: string): Promise<FeedRead>;
  /** Opens a `transtrack://` link in TransTrack, or the app itself (null). False when it isn't there. */
  open(link: string | null): boolean;
}

export default requireNativeModule<TransTrackModule>('TransTrackModule');
