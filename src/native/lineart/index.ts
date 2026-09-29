import LineartModule from 'lineart-module';

/**
 * Sole app-level entry point for the lineart-module native calls — nothing
 * outside `src/native/**` should import `lineart-module` directly.
 */
export function generateLineArtForPackage(packageName: string): Promise<string | null> {
  return LineartModule.generateForPackage(packageName);
}

export function generateLineArtFromBase64(base64Png: string): Promise<string | null> {
  return LineartModule.generateFromBase64(base64Png);
}
