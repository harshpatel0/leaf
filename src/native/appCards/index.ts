import AppCardsModule, { type AppAnswer, type CardApp } from 'appcards-module';

export type { AppAnswer, CardApp };

/**
 * Sole app-level entry point for the appcards-module native calls - nothing
 * outside `src/native/**` should import `appcards-module` directly.
 */
export const listCardApps = (): Promise<CardApp[]> => AppCardsModule.list();

export const askApp = (app: { packageName: string; certificate: string }, path: string, json: string, maxChars: number): Promise<AppAnswer> =>
  AppCardsModule.ask(app.packageName, app.certificate, path, json, maxChars);

export const copyAppPicture = (app: { packageName: string; certificate: string }, uri: string, file: string, maxBytes: number): Promise<boolean> =>
  AppCardsModule.copyPicture(app.packageName, app.certificate, uri, file, maxBytes);

export const watchCardApps = (packageNames: string[]): void => AppCardsModule.watch(packageNames);

/** An app says something of its is new. Returns how to stop listening. */
export function onAppCardsChanged(listener: (change: { packageName: string; path: string }) => void): () => void {
  const subscription = AppCardsModule.addListener('onCardsChanged', listener);
  return () => subscription.remove();
}
