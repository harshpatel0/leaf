import WidgetsModule, { AppWidgetView, type AndroidWidgetProvider } from 'widgets-module';

export { AppWidgetView };
export type { AndroidWidgetProvider };

/**
 * Sole app-level entry point for widgets-module - nothing outside
 * `src/native/**` should import `widgets-module` directly.
 */
export function listWidgetProviders(): Promise<AndroidWidgetProvider[]> {
  return WidgetsModule.listProviders();
}

export function addAndroidWidget(provider: string): Promise<number | null> {
  return WidgetsModule.addWidget(provider);
}

export function deleteAndroidWidget(widgetId: number): void {
  try {
    WidgetsModule.deleteWidget(widgetId);
  } catch {
    // Already gone.
  }
}

export function reconfigureAndroidWidget(widgetId: number): Promise<boolean> {
  return WidgetsModule.reconfigureWidget(widgetId).catch(() => false);
}
