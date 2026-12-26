export interface NativeActiveNotification {
  key: string;
  packageName: string;
  title: string | null;
  text: string | null;
  subText: string | null;
  /** The expanded text (BigTextStyle), when the app sets one; many apps leave `text` empty or cut short. */
  bigText?: string | null;
  /** The summary of a bundle (several emails under one heading): its children are listed too. */
  isGroupSummary?: boolean;
  postTime: number;
  isOngoing: boolean;
  category: string | null;
  progress: number | null;
  progressMax: number | null;
  progressIndeterminate: boolean;
  /** Provisional Android 16 "Live Updates" extras - see CanopyNotificationListenerService.kt. */
  liveUpdateExtras: Record<string, string>;
}

/** An ongoing notification with a live signal - what the Live card shows. */
export interface NativeLiveNotification {
  key: string;
  packageName: string;
  appLabel: string;
  title: string | null;
  text: string | null;
  subText: string | null;
  postTime: number;
  /** Notification "when" - the chronometer base for timers. */
  when: number;
  usesChronometer: boolean;
  chronometerCountDown: boolean;
  category: string | null;
  /** Promoted as an Android 16 live update. */
  isPromoted: boolean;
  progress: number | null;
  progressMax: number | null;
  progressIndeterminate: boolean;
  /** Android 16 ProgressStyle segments (e.g. a delivery's stages); null otherwise. */
  segments: { length: number; color: number }[] | null;
  /** `file://` PNG of the notification's large icon, if any. */
  iconUri: string | null;
  /** Tappable actions (reply actions are left out). */
  actions: { index: number; title: string }[];
}

export type MediaPlaybackState = 'playing' | 'paused' | 'buffering' | 'stopped' | 'none';

/** A media app's own notification: its buttons (Like...) and whether it's playing on another device. Never shown as a notification. */
export interface NativeMediaNotification {
  key: string;
  packageName: string;
  title: string | null;
  text: string | null;
  subText: string | null;
  category: string | null;
  /** The playback is on another device (Spotify Connect, a cast). */
  remote: boolean;
  actions: { index: number; title: string }[];
}

export interface NativeMediaSession {
  key: string;
  packageName: string;
  appLabel: string;
  title: string;
  artist: string | null;
  album: string | null;
  /** `file://` JPEG of the artwork, if the app provides it. */
  artUri: string | null;
  durationMs: number | null;
  /** Position at `capturedAt` (wall-clock ms); extrapolate with `speed` while playing. */
  positionMs: number;
  capturedAt: number;
  speed: number;
  state: MediaPlaybackState;
  canPrevious: boolean;
  canNext: boolean;
  canSeek: boolean;
  /** Buttons the app put on its media session itself (Shuffle, Repeat, Like...): the id to press, and the app's name for it. */
  customActions: { action: string; name: string }[];
  /** It's on a computer with LeafDesk. Never from the module itself. */
  computer?: boolean;
  /** Which device it's on, by name. Not there: this phone. */
  device?: string;
}

export type MediaCommand = 'play' | 'pause' | 'toggle' | 'next' | 'previous' | 'seek' | 'open';

export type NotificationsModuleEvents = {
  onNotificationsChanged: () => void;
  onMediaChanged: () => void;
};

/** A chat notification: its recent messages (as the app put them in the notification - nothing is stored), picture and buttons. */
export interface NativeMessageNotification {
  key: string;
  packageName: string;
  appLabel: string;
  /** The chat's name, or the sender's. */
  title: string | null;
  isGroup: boolean;
  postTime: number;
  /** `file://` PNG of the chat's / sender's picture, if any. */
  iconUri: string | null;
  messages: { sender: string | null; text: string | null; time: number; mime: string | null; uri: string | null }[];
  /** The app offers a reply box (a RemoteInput) on this notification. */
  canReply: boolean;
  /** The app's own buttons (Like, Mark as read, Mute...); the reply is not among them. */
  actions: { index: number; title: string }[];
}
