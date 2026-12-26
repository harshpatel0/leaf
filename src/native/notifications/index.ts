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

import { useUiStore } from '@/data/uiStore';

import {
  demoActive,
  demoChats,
  demoDismissed,
  demoLive,
} from './demo';

export { chatPicture } from './demo';
export type { MediaCommand, MediaPlaybackState, NativeActiveNotification, NativeLiveNotification, NativeMediaNotification, NativeMediaSession, NativeMessageNotification };

/**
 * Sole app-level entry point for the notifications-module native calls -
 * nothing outside `src/native/**` should import `notifications-module` directly.
 *
 * Demo mode (Settings -> About) answers from `./demo` instead, so clips can be recorded with fake notifications.
 * Music stays real on purpose: pick a nice album to play and it shows as it is.
 */
const demo = () => useUiStore.getState().demoMode;

/** Everyone listening for changes, so switching demo mode on or off (or clearing a fake chat) refreshes them like a real change. */
const changeListeners = new Set<() => void>();
const mediaListeners = new Set<() => void>();

/** Demo mode was switched, or a fake notification changed: tell the listeners. */
export function pokeNotificationListeners(): void {
  changeListeners.forEach((fn) => fn());
  mediaListeners.forEach((fn) => fn());
}

export function setDemoMode(on: boolean): void {
  demoDismissed.clear();
  useUiStore.getState().setDemoMode(on);
  pokeNotificationListeners();
}

/** One code read from a text (see setSmsCodes). */
export interface SmsCode {
  sender: string;
  code: string;
  time: number;
}

/** Switch reading codes from incoming texts on or off. Off also forgets what was kept. Does nothing on a build from before it. */
export function setSmsCodes(on: boolean): void {
  if (typeof NotificationsModule.setSmsCodes === 'function') NotificationsModule.setSmsCodes(on);
}

/** The codes from texts still fresh (ten minutes); none when off, not allowed, or on an older build. */
export function getSmsCodes(): SmsCode[] {
  return typeof NotificationsModule.getSmsCodes === 'function' ? NotificationsModule.getSmsCodes() : [];
}

export function hasNotificationAccess(): Promise<boolean> {
  return demo() ? Promise.resolve(true) : NotificationsModule.hasNotificationAccess();
}

const faces = new Map<string, Promise<{ label: string; iconUri: string | null }>>();

/** The name and icon of an app you can't open, such as Android's own screenshot tool. */
export function getAppFace(packageName: string): Promise<{ label: string; iconUri: string | null }> {
  let face = faces.get(packageName);
  if (!face) faces.set(packageName, (face = NotificationsModule.getAppFace(packageName).catch(() => ({ label: packageName, iconUri: null }))));
  return face;
}

export function getActiveNotifications(): Promise<NativeActiveNotification[]> {
  return demo() ? Promise.resolve(demoActive()) : NotificationsModule.getActiveNotifications();
}

export function getPackagesWithNotifications(): Promise<string[]> {
  return demo()
    ? Promise.resolve([...demoChats(), ...demoActive()].map((n) => n.packageName))
    : NotificationsModule.getPackagesWithNotifications();
}

export function getLiveNotifications(includeProgress: boolean): Promise<NativeLiveNotification[]> {
  return demo() ? Promise.resolve(demoLive()) : NotificationsModule.getLiveNotifications(includeProgress);
}

export function openNotification(key: string): Promise<boolean> {
  return demo() ? Promise.resolve(true) : NotificationsModule.openNotification(key);
}

/** For when Leaf may not be on screen, which `openNotification` needs. `waiting`: it opens once the phone is unlocked. Null: it's gone. */
export function openNotificationFromAfar(key: string): Promise<'opened' | 'waiting' | null> {
  return demo() ? Promise.resolve('opened') : NotificationsModule.openNotificationFromAfar(key);
}

export function invokeNotificationAction(key: string, index: number): Promise<boolean> {
  return demo() ? Promise.resolve(true) : NotificationsModule.invokeNotificationAction(key, index);
}

export function getMessageNotifications(): Promise<NativeMessageNotification[]> {
  return demo() ? Promise.resolve(demoChats()) : NotificationsModule.getMessageNotifications();
}

export function replyToNotification(key: string, text: string): Promise<boolean> {
  return demo() ? Promise.resolve(true) : NotificationsModule.replyToNotification(key, text);
}

/** Clear one notification from the shade. */
export function dismissNotification(key: string): Promise<boolean> {
  if (!demo()) return NotificationsModule.dismissNotification(key);
  demoDismissed.add(key);
  pokeNotificationListeners();
  return Promise.resolve(true);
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

type Press = (key: string, command: Exclude<MediaCommand, 'open'>, to: number | null) => boolean;
const elsewhere = new Map<string, Press>();

/** How to press the buttons of players that aren't on this phone, whose keys are `from/key`. Null: there are none any more. */
export function sendElsewhere(from: string, press: Press | null): void {
  if (press) elsewhere.set(from, press);
  else elsewhere.delete(from);
}

export function mediaCommand(sessionKey: string, command: MediaCommand, argument: number | null = null): Promise<boolean> {
  const slash = sessionKey.indexOf('/');
  const press = elsewhere.get(sessionKey.slice(0, slash));
  // An app on a computer can't be brought up from here.
  if (press) return Promise.resolve(command !== 'open' && press(sessionKey.slice(slash + 1), command, argument));
  return NotificationsModule.mediaCommand(sessionKey, command, argument);
}

/** Notifications changed (debounced natively). Returns an unsubscribe fn. */
export function onNotificationsChanged(listener: () => void): () => void {
  const subscription = NotificationsModule.addListener('onNotificationsChanged', listener);
  changeListeners.add(listener);
  return () => {
    subscription.remove();
    changeListeners.delete(listener);
  };
}

/** A media session started, stopped, or changed track / state. Returns an unsubscribe fn. */
export function onMediaChanged(listener: () => void): () => void {
  const subscription = NotificationsModule.addListener('onMediaChanged', listener);
  mediaListeners.add(listener);
  return () => {
    subscription.remove();
    mediaListeners.delete(listener);
  };
}
