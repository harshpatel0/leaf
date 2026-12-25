import { ResultCode, startActivityAsync } from 'expo-intent-launcher';
import { Alert } from 'react-native';

import { useRootStore } from '@/data/rootStore';
import { remoteData, useRemoteStore } from '@/external/store';
import { listCardApps } from '@/native/appCards';
import { removeRemoteServer } from '@/root/retireRemote';
import { toast } from '@/ui/toast';

interface CardApp {
  packageName: string;
  label: string;
}

const sourceOf = (packageName: string) => useRemoteStore.getState().servers.find((server) => server.app?.packageName === packageName);

/**
 * Uninstalls an app that has cards. Android asks too, but it can't say that cards go with it. `onGone`: it's been uninstalled, and
 * its cards are about to go.
 */
export function offerUninstall(app: CardApp, onGone: () => void): void {
  const source = sourceOf(app.packageName);
  const count = useRootStore.getState().cards.filter((card) => source && remoteData(card).server === source.id).length;
  if (count === 0) {
    void uninstall(app, onGone);
    return;
  }
  Alert.alert(`Uninstall ${app.label}?`, `The whole app goes from your phone, and ${count === 1 ? 'its card leaves' : `its ${count} cards leave`} Root.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Uninstall', style: 'destructive', onPress: () => void uninstall(app, onGone) },
  ]);
}

async function uninstall({ packageName, label }: CardApp, onGone: () => void): Promise<void> {
  try {
    const { resultCode } = await startActivityAsync('android.intent.action.UNINSTALL_PACKAGE', {
      data: `package:${packageName}`,
      // Otherwise Android comes back before it's done, and doesn't say how it went.
      extra: { 'android.intent.extra.RETURN_RESULT': true },
    });
    if (resultCode !== ResultCode.Success) return;
    // An app that came with the phone only loses its updates, and may still have cards.
    if ((await listCardApps()).some((app) => app.packageName === packageName)) return;
  } catch {
    toast(`${label} couldn’t be uninstalled.`);
    return;
  }
  onGone();
  const source = sourceOf(packageName);
  if (source) removeRemoteServer(source.id);
  toast(`${label} is uninstalled.`);
}
