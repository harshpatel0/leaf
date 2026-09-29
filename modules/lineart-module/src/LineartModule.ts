import { NativeModule, requireNativeModule } from 'expo';

declare class LineartModule extends NativeModule<{}> {
  /** Base64-encoded PNG line-art rendition of the given app's icon, or null on failure. */
  generateForPackage(packageName: string): Promise<string | null>;
  /** Same algorithm, applied to an arbitrary base64-encoded source PNG (e.g. an icon-pack icon). */
  generateFromBase64(base64Png: string): Promise<string | null>;
}

export default requireNativeModule<LineartModule>('LineartModule');
