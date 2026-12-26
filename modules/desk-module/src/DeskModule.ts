import { NativeModule, requireNativeModule } from 'expo';

import type { DeskModuleEvents, DeskPermission, DeskStatus } from './DeskModule.types';

declare class DeskModule extends NativeModule<DeskModuleEvents> {
  status(): DeskStatus;
  /** Opens the WiFi's way in. How it went arrives as a status; it closes when idle, or when the WiFi goes, and opens by itself when a paired computer is near. */
  start(): void;
  /** Closes it, and it stays closed until `start`. */
  stop(): void;
  setNearby(on: boolean): void;
  checkNearby(): void;
  setDirect(on: boolean): void;
  checkDirect(): void;
  setCable(on: boolean): void;
  checkCable(): void;
  /** Lets in, over WiFi or by cable, the computer whose QR code held these. False when they aren't a code. */
  pair(key: string, secret: string, may: DeskPermission[]): boolean;
  cancelPairing(): void;
  setMay(id: string, may: DeskPermission[]): void;
  unpair(id: string): void;
  /** False when that computer isn't connected. */
  send(id: string, json: string): boolean;
  /** Your answer to whether a computer may use photos and files: `yes` until LeafDesk is turned off, `always` until you change it. */
  allowFiles(id: string, answer: 'yes' | 'always' | 'no'): void;
  /** The newest screenshot taken since then (milliseconds). */
  screenshot(since: number): Promise<{ id: string; time: number } | null>;
  /** Whether to say how the phone is doing, as `onPhone`: at once, then on each change. */
  watchPhone(on: boolean): void;
  /** Whether to say when a screenshot is taken, as `onScreenshot`. */
  watchScreenshots(on: boolean): void;
  /** Whether to say what's copied on the phone, as `onCopied`. Android only lets Leaf see it while Leaf is in front. */
  shareCopies(on: boolean): void;
  /** Puts text on the phone's clipboard. `secret`: Android hides it when it shows what was copied. */
  copy(text: string, secret: boolean): void;
}

export default requireNativeModule<DeskModule>('DeskModule');
