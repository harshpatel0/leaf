import { NativeModule, requireNativeModule } from 'expo';

import type {
  MediaCommand,
  NativeActiveNotification,
  NativeLiveNotification,
  NativeMediaNotification,
  NativeMediaSession,
  NativeMessageNotification,
  NotificationsModuleEvents,
} from './NotificationsModule.types';

declare class NotificationsModule extends NativeModule<NotificationsModuleEvents> {
  /** Read verification codes from incoming texts (needs the SMS permission): only the code is kept, for ten minutes. */
  setSmsCodes(on: boolean): void;
  /** Codes from texts that are still fresh: sender, digits, time (ms). */
  getSmsCodes(): { sender: string; code: string; time: number }[];
  hasNotificationAccess(): Promise<boolean>;
  getActiveNotifications(): Promise<NativeActiveNotification[]>;
  /** For an app that isn't among the installed ones you can open, such as Android's own screenshot tool. */
  getAppFace(packageName: string): Promise<{ label: string; iconUri: string | null }>;
  getPackagesWithNotifications(): Promise<string[]>;
  getLiveNotifications(includeProgress: boolean): Promise<NativeLiveNotification[]>;
  /** Fires the notification's tap action (or opens its app). */
  openNotification(key: string): Promise<boolean>;
  openNotificationFromAfar(key: string): Promise<'opened' | 'waiting' | null>;
  invokeNotificationAction(key: string, index: number): Promise<boolean>;
  getMessageNotifications(): Promise<NativeMessageNotification[]>;
  /** Fills the notification's reply box and sends it. */
  replyToNotification(key: string, text: string): Promise<boolean>;
  dismissNotification(key: string): Promise<boolean>;
  getMediaSessions(): Promise<NativeMediaSession[]>;
  getMediaNotifications(): Promise<NativeMediaNotification[]>;
  /** Presses one of a session's own buttons (its `customActions`). */
  mediaCustomAction(sessionKey: string, action: string): Promise<boolean>;
  /** `argument` is the position in ms for "seek". */
  mediaCommand(sessionKey: string, command: MediaCommand, argument: number | null): Promise<boolean>;
}

export default requireNativeModule<NotificationsModule>('NotificationsModule');
