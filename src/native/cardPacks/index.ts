import CardPacksModule from 'cardpacks-module';

/**
 * Sole app-level entry point for the cardpacks-module native calls - nothing
 * outside `src/native/**` should import `cardpacks-module` directly.
 */
export const canRunPackCode = (): boolean => CardPacksModule.canRun();

export const runPackScript = (script: string, maxChars: number): Promise<string> => CardPacksModule.run(script, maxChars);

export const unzipPack = (from: string, to: string, maxFiles: number, maxBytes: number): Promise<string[]> => CardPacksModule.unzip(from, to, maxFiles, maxBytes);
