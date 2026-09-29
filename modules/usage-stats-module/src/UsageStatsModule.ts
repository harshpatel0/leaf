import { NativeModule, requireNativeModule } from 'expo';

declare class UsageStatsModule extends NativeModule<{}> {
  hasUsageAccess(): Promise<boolean>;
  /** packageName -> minutes of foreground usage since `sinceEpochMs`. Empty if access isn't granted. */
  getUsageMinutes(packageNames: string[], sinceEpochMs: number): Promise<Record<string, number>>;
}

export default requireNativeModule<UsageStatsModule>('UsageStatsModule');
