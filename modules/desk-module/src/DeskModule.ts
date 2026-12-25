import { NativeModule, requireNativeModule } from 'expo';

import type { DeskModuleEvents, DeskStatus } from './DeskModule.types';

declare class DeskModule extends NativeModule<DeskModuleEvents> {
  status(): DeskStatus;
  /** Turns the server on. How it went arrives as a status; it turns itself off when idle, or when the WiFi goes. */
  start(): void;
  stop(): void;
  /** Turns the server on and lets in the computer whose QR code held these. False when they aren't a code. */
  pair(key: string, secret: string, canEdit: boolean): boolean;
  cancelPairing(): void;
  setCanEdit(id: string, canEdit: boolean): void;
  unpair(id: string): void;
  /** False when that computer isn't connected. */
  send(id: string, json: string): boolean;
}

export default requireNativeModule<DeskModule>('DeskModule');
