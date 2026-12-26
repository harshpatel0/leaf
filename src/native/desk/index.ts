import { PermissionsAndroid, Platform } from 'react-native';

import DeskModule, { type DeskComputer, type DeskDoing, type DeskMessage, type DeskMoving, type DeskPermission, type DeskPhoneStatus, type DeskStatus } from 'desk-module';

export type { DeskComputer, DeskDoing, DeskMessage, DeskMoving, DeskPermission, DeskPhoneStatus, DeskStatus };

/**
 * Sole app-level entry point for the desk-module native calls - nothing
 * outside `src/native/**` should import `desk-module` directly.
 */
export const deskStatus = (): DeskStatus => DeskModule.status();
/** Opens the WiFi's way in, and lets it open by itself from then on. */
export const startDesk = (): void => DeskModule.start();
/** Closes it, until you turn it on again. */
export const stopDesk = (): void => DeskModule.stop();
/** Whether paired computers may call over Bluetooth. Remembered. */
export const setDeskNearby = (on: boolean): void => DeskModule.setNearby(on);
/** Picks Bluetooth up again if it's switched on: as Leaf starts, or after you've allowed it. */
export const checkDeskNearby = (): void => DeskModule.checkNearby();

/** Whether paired computers may have the phone connect to them over WiFi Direct. Remembered. */
export const setDeskDirect = (on: boolean): void => DeskModule.setDirect(on);

/** Asks for what WiFi Direct needs. From Android 13 that's in “Nearby devices” with Bluetooth, so if you've allowed that, Android doesn't ask again. Before, it's location. */
export async function askDeskDirect(): Promise<void> {
  const { NEARBY_WIFI_DEVICES, ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION } = PermissionsAndroid.PERMISSIONS;
  await PermissionsAndroid.requestMultiple(Number(Platform.Version) >= 33 ? [NEARBY_WIFI_DEVICES] : [ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION]);
  DeskModule.checkDirect();
}

/** Has another look at whether it's allowed. */
export const checkDeskDirect = (): void => DeskModule.checkDirect();

/** Whether paired computers may call by cable. Remembered. */
export const setDeskCable = (on: boolean): void => DeskModule.setCable(on);
/** Picks the cable up again if it's switched on, as Leaf starts. */
export const checkDeskCable = (): void => DeskModule.checkCable();

/** Asks for what Android calls "Nearby devices". Before Android 12 there's nothing to ask. */
export async function askDeskNearby(): Promise<boolean> {
  if (Number(Platform.Version) < 31) return true;
  const { BLUETOOTH_ADVERTISE, BLUETOOTH_CONNECT } = PermissionsAndroid.PERMISSIONS;
  const said = await PermissionsAndroid.requestMultiple([BLUETOOTH_ADVERTISE, BLUETOOTH_CONNECT]);
  return Object.values(said).every((one) => one === PermissionsAndroid.RESULTS.GRANTED);
}

export const pairDesk = (key: string, secret: string, may: DeskPermission[]): boolean => DeskModule.pair(key, secret, may);
export const cancelDeskPairing = (): void => DeskModule.cancelPairing();
export const setDeskMay = (id: string, may: DeskPermission[]): void => DeskModule.setMay(id, may);
export const unpairDesk = (id: string): void => DeskModule.unpair(id);
/** False when that computer isn't connected. */
export const sendToDesk = (id: string, json: string): boolean => DeskModule.send(id, json);
/** Your answer to whether a computer may use photos and files: `yes` until LeafDesk is turned off, `always` until you change it. */
export const allowDeskFiles = (id: string, answer: 'yes' | 'always' | 'no'): void => DeskModule.allowFiles(id, answer);
/** The newest screenshot taken since then (milliseconds). */
export const newScreenshot = (since: number): Promise<{ id: string; time: number } | null> => DeskModule.screenshot(since);

/** Word of each new screenshot, as soon as it can be read. */
export function onScreenshot(listener: () => void): () => void {
  const subscription = DeskModule.addListener('onScreenshot', listener);
  DeskModule.watchScreenshots(true);
  return () => {
    subscription.remove();
    DeskModule.watchScreenshots(false);
  };
}

export const watchPhone = (on: boolean): void => DeskModule.watchPhone(on);
export const shareCopies = (on: boolean): void => DeskModule.shareCopies(on);
/** `secret`: Android hides it when it shows what was copied. */
export const copyFromDesk = (text: string, secret: boolean): void => DeskModule.copy(text, secret);

export function onDeskStatus(listener: (status: DeskStatus) => void): () => void {
  const subscription = DeskModule.addListener('onStatus', listener);
  return () => subscription.remove();
}

export function onDeskMessage(listener: (message: DeskMessage) => void): () => void {
  const subscription = DeskModule.addListener('onMessage', listener);
  return () => subscription.remove();
}

/** Something a computer did with photos or files. */
export function onDeskDoing(listener: (doing: DeskDoing) => void): () => void {
  const subscription = DeskModule.addListener('onDoing', listener);
  return () => subscription.remove();
}

/** How a file on its way is going. */
export function onDeskMoving(listener: (moving: DeskMoving) => void): () => void {
  const subscription = DeskModule.addListener('onMoving', listener);
  return () => subscription.remove();
}

export function onDeskPhone(listener: (status: DeskPhoneStatus) => void): () => void {
  const subscription = DeskModule.addListener('onPhone', listener);
  return () => subscription.remove();
}

export function onPhoneCopied(listener: (text: string) => void): () => void {
  const subscription = DeskModule.addListener('onCopied', ({ text }) => listener(text));
  return () => subscription.remove();
}
