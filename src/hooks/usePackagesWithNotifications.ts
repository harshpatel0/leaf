import { AppState } from 'react-native';
import { create } from 'zustand';

import { getPackagesWithNotifications, hasNotificationAccess, onNotificationsChanged } from '@/native/notifications';

const POLL_MS = 15000;

interface NotificationBadgeState {
  packages: Set<string>;
}

const useNotificationBadgeStore = create<NotificationBadgeState>(() => ({ packages: new Set() }));

let started = false;

/**
 * One shared badge source for every dot on screen: refreshed on the native
 * change event, with a slow poll as a safety net. Only publishes when the set
 * actually changes, so idle refreshes re-render nothing.
 */
export function startNotificationBadgeSync(): void {
  if (started) return;
  started = true;

  const poll = async () => {
    if (AppState.currentState !== 'active') return;
    // Access taken away: no dots, rather than the last ones for good.
    const next = new Set((await hasNotificationAccess()) ? await getPackagesWithNotifications() : []);
    const current = useNotificationBadgeStore.getState().packages;
    const changed = next.size !== current.size || [...next].some((pkg) => !current.has(pkg));
    if (changed) useNotificationBadgeStore.setState({ packages: next });
  };

  void poll();
  // Native pushes a change event; the interval is only a safety net.
  onNotificationsChanged(() => void poll());
  setInterval(() => void poll(), POLL_MS);
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void poll();
  });
}

/** Packages currently showing at least one notification. */
export function usePackagesWithNotifications(): Set<string> {
  return useNotificationBadgeStore((state) => state.packages);
}

/** Whether one package has a notification - re-renders only when that answer flips. */
export function useHasNotification(packageName: string): boolean {
  return useNotificationBadgeStore((state) => state.packages.has(packageName));
}

/** Whether any of these packages has a notification (e.g. a drawer's dash). */
export function useAnyHasNotification(packageNames: string[]): boolean {
  return useNotificationBadgeStore((state) => packageNames.some((pkg) => state.packages.has(pkg)));
}
