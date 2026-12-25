import { NativeModule, requireNativeModule } from 'expo';

import type { AppAnswer, AppCardsModuleEvents, CardApp } from './AppCardsModule.types';

declare class AppCardsModule extends NativeModule<AppCardsModuleEvents> {
  /** Apps that offer cards, by name. Starts none of them. */
  list(): Promise<CardApp[]>;
  /** Asks an app one thing, if it's still signed with `certificate`. Never rejects, but an app that hangs keeps it waiting. */
  ask(packageName: string, certificate: string, path: string, json: string, maxChars: number): Promise<AppAnswer>;
  /** Copies one of the app's own `content://` pictures to a file of Leaf's. False when it can't, or it isn't a picture. */
  copyPicture(packageName: string, certificate: string, uri: string, file: string, maxBytes: number): Promise<boolean>;
  /** Listens for news from these apps, and no others. */
  watch(packageNames: string[]): void;
}

export default requireNativeModule<AppCardsModule>('AppCardsModule');
