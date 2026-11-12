import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useState } from 'react';

import { PageId } from '@/consts/pages';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useMessagesStore } from '@/data/messagesStore';
import { useRootStore } from '@/data/rootStore';
import { useCurrentMedia, useLivePolling, useVisibleLive } from '@/data/liveStore';
import { useUiStore } from '@/data/uiStore';
import { buildGlance, type GlanceItem } from '@/glance/sources';
import { useAppActive } from '@/hooks/useAppActive';
import { useNow } from '@/hooks/useNow';
import { getActiveNotifications, onNotificationsChanged, openNotification, type NativeActiveNotification } from '@/native/notifications';
import { refreshTraffic } from '@/root/widgets/traffic/model';
import { refreshCalendarCache, useCalendarCache } from '@/root/widgets/calendar/upcoming';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';

/** Everything worth a glance now (see buildGlance). While `enabled` and Tiles is showing it keeps the shade and calendar current. */
export function useGlanceItems(enabled: boolean): GlanceItem[] {
  const chats = useMessagesStore((s) => s.chats);
  const cards = useRootStore((s) => s.cards);
  const events = useCalendarCache((s) => s.events);
  const off = useUiStore((s) => s.glanceOff);
  const glanceApps = useUiStore((s) => s.glanceApps);
  const liveInGlance = useUiStore((s) => s.liveInGlance);
  const liveNow = useVisibleLive();
  const mediaInGlance = useUiStore((s) => s.mediaInGlance);
  const media = useCurrentMedia();
  const installed = useInstalledAppsStore((s) => s.apps);
  const active = useAppActive();
  const onTiles = useUiStore((s) => s.settledPage === PageId.Tiles);
  const now = useNow();
  const [notifs, setNotifs] = useState<NativeActiveNotification[]>([]);

  const wantsShade = !off.includes('messages') || !off.includes('codes') || !off.includes('parcels') || !off.includes('calls') || (!off.includes('apps') && glanceApps.length > 0);
  const wantsCalendar = !off.includes('calendar');
  const hiddenCalendars = (cards.find((c) => c.type === 'calendar')?.data as { hiddenCalendarIds?: string[] } | undefined)?.hiddenCalendarIds;
  const live = active && onTiles && enabled;
  useEffect(() => {
    if (!live || !wantsShade) return;
    const load = () => {
      void useMessagesStore.getState().refresh();
      void getActiveNotifications().then(setNotifs);
    };
    load();
    return onNotificationsChanged(load);
  }, [live, wantsShade]);
  // Keep progress and timers current while a live card can be seen.
  useLivePolling(live && liveInGlance && liveNow.length > 0);
  // A Traffic card with a route: its drive times are looked at (paced by the card, every five minutes at most) while Tiles is showing.
  const trafficIds = off.includes('traffic') ? '' : cards.filter((c) => c.type === 'traffic' && !c.deactivated && (c.data as { to?: unknown }).to).map((c) => c.id).join(',');
  useEffect(() => {
    if (!live || !trafficIds) return;
    for (const id of trafficIds.split(',')) void refreshTraffic(id, true);
  }, [live, trafficIds, now]);
  useEffect(() => {
    if (live && wantsCalendar) void refreshCalendarCache(hiddenCalendars ?? []);
  }, [live, wantsCalendar, hiddenCalendars, now]);

  return useMemo(
    () =>
      buildGlance({
        now,
        off,
        cards,
        events,
        notifs,
        chats,
        live: liveNow,
        liveInGlance,
        media,
        mediaInGlance,
        apps: glanceApps,
        appInfo: (pkg) => {
          const app = installed.find((a) => a.packageName === pkg);
          return { label: app?.label ?? pkg, iconUri: app?.iconUri ?? null };
        },
        copy: (code) => {
          haptics.step();
          void Clipboard.setStringAsync(code);
          toast('Code copied');
        },
        open: (key) => void openNotification(key),
      }),
    [now, off, cards, events, notifs, chats, liveNow, liveInGlance, media, mediaInGlance, glanceApps, installed],
  );
}
