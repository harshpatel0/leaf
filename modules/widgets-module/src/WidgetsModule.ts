import { NativeModule, requireNativeModule } from 'expo';

import type { AndroidWidgetProvider } from './WidgetsModule.types';

declare class WidgetsModule extends NativeModule {
  listProviders(): Promise<AndroidWidgetProvider[]>;
  /** Binds (asking the user once if needed) and runs the widget's setup. Resolves its id, or null if cancelled. */
  addWidget(provider: string): Promise<number | null>;
  deleteWidget(widgetId: number): void;
  /** Opens the widget's own settings again; false if it has none. */
  reconfigureWidget(widgetId: number): Promise<boolean>;
}

export default requireNativeModule<WidgetsModule>('WidgetsModule');
