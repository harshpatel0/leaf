import NotificationsModule from 'notifications-module';
import type {
  MediaCommand,
  MediaPlaybackState,
  NativeActiveNotification,
  NativeLiveNotification,
  NativeMediaNotification,
  NativeMediaSession,
  NativeMessageNotification,
} from 'notifications-module';

export type { MediaCommand, MediaPlaybackState, NativeActiveNotification, NativeLiveNotification, NativeMediaNotification, NativeMediaSession, NativeMessageNotification };

/**
 * Sole app-level entry point for the notifications-module native calls - 
 * nothing outside `src/native/**` should import `notifications-module` directly.
 */
export function hasNotificationAccess(): Promise<boolean> {
  return NotificationsModule.hasNotificationAccess();
}

export function getActiveNotifications(): Promise<NativeActiveNotification[]> {
  return NotificationsModule.getActiveNotifications();
}

export function getPackagesWithNotifications(): Promise<string[]> {
  return NotificationsModule.getPackagesWithNotifications();
}

export function getLiveNotifications(includeProgress: boolean): Promise<NativeLiveNotification[]> {
  return NotificationsModule.getLiveNotifications(includeProgress);
}

export function openNotification(key: string): Promise<boolean> {
  return NotificationsModule.openNotification(key);
}

export function invokeNotificationAction(key: string, index: number): Promise<boolean> {
  return NotificationsModule.invokeNotificationAction(key, index);
}

export function getMessageNotifications(): Promise<NativeMessageNotification[]> {
  return NotificationsModule.getMessageNotifications();
}

export function replyToNotification(key: string, text: string): Promise<boolean> {
  return NotificationsModule.replyToNotification(key, text);
}

/** Clear one notification from the shade. */
export function dismissNotification(key: string): Promise<boolean> {
  return NotificationsModule.dismissNotification(key);
}

export function getMediaSessions(): Promise<NativeMediaSession[]> {
  return NotificationsModule.getMediaSessions();
}

export function mediaCustomAction(sessionKey: string, action: string): Promise<boolean> {
  return NotificationsModule.mediaCustomAction(sessionKey, action);
}

export function getMediaNotifications(): Promise<NativeMediaNotification[]> {
  return NotificationsModule.getMediaNotifications();
}

export function mediaCommand(sessionKey: string, command: MediaCommand, argument: number | null = null): Promise<boolean> {
  return NotificationsModule.mediaCommand(sessionKey, command, argument);
}

/** Notifications changed (debounced natively). Returns an unsubscribe fn. */
export function onNotificationsChanged(listener: () => void): () => void {
  const subscription = NotificationsModule.addListener('onNotificationsChanged', listener);
  return () => subscription.remove();
}

/** A media session started, stopped, or changed track / state. Returns an unsubscribe fn. */
export function onMediaChanged(listener: () => void): () => void {
  const subscription = NotificationsModule.addListener('onMediaChanged', listener);
  return () => subscription.remove();
}
