import { NativeModule, requireNativeModule } from 'expo';

declare class CardPacksModule extends NativeModule {
  /** Whether this phone has a sandbox to run a pack's code in (Android 8 and a new enough WebView). */
  canRun(): boolean;
  /** Runs a script in a new sandbox of its own and gives what it comes to. Rejects if it fails, takes too long or answers too much. */
  run(script: string, maxChars: number): Promise<string>;
  /** Unpacks a zip into a folder, within limits. Gives the names of its files, from the folder. */
  unzip(from: string, to: string, maxFiles: number, maxBytes: number): Promise<string[]>;
}

export default requireNativeModule<CardPacksModule>('CardPacksModule');
