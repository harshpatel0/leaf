import { Image } from 'expo-image';
import { AppWindow } from 'lucide-react-native';

import { useInstalledAppsStore } from '@/data/installedAppsStore';

/** An app's own icon, as Android gives it; a plain one for an app with nothing to open. */
export function AppIcon({ packageName, size, color }: { packageName: string; size: number; color: string }) {
  const uri = useInstalledAppsStore((state) => state.apps.find((app) => app.packageName === packageName)?.iconUri);
  return uri ? <Image source={{ uri }} style={{ width: size, height: size }} /> : <AppWindow size={size} color={color} />;
}
