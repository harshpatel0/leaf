import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Linking } from 'react-native';

import { PageId } from '@/consts/pages';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useMessagesStore } from '@/data/messagesStore';
import { useRootStore } from '@/data/rootStore';
import { useCurrentMedia, useLivePolling, useVisibleLive } from '@/data/liveStore';
import { useUiStore } from '@/data/uiStore';
import { useDeskActivity } from '@/desk/activity';
import { looksSecret } from '@/desk/secret';
import { useDeskStore } from '@/desk/store';
import { toggleDesk } from '@/desk/turnOn';
import { useRemoteGlance } from '@/external/glance';
import { deskGlance, NO_DESK } from '@/glance/desk';
import { buildGlance, type GlanceItem } from '@/glance/sources';
import { useAppActive } from '@/hooks/useAppActive';
import { useNow } from '@/hooks/useNow';
import { copyFromDesk } from '@/native/desk';
import { getActiveNotifications, getSmsCodes, onNotificationsChanged, openNotification, type NativeActiveNotification, type SmsCode } from '@/native/notifications';
import { refreshTraffic } from '@/root/widgets/traffic/model';
import { refreshCalendarCache, useCalendarCache } from '@/root/widgets/calendar/upcoming';
import { currentLeave, currentRides } from '@/transtrack/describe';
import { useTransTrackOn, useTransTrackStore, useTransTrackWatch } from '@/transtrack/store';
import { toast } from '@/ui/toast';
import { updateGlance } from '@/updates/glance';
import { updateFor, useUpdateStore } from '@/updates/store';
import { useChangelogStore } from '@/components/ChangelogSheet';
import { updateFromGlance } from '@/updates/UpdateSheet';
import { haptics } from '@/utils/haptics';

/** The last list handed out. Card data churns (timers, refreshes) without changing what shows, and a new list re-renders the whole stack. */
let previous: GlanceItem[] = [];

/** `next`, unless it says the same as the last list (same items, text and live data): then that list, so nothing downstream re-renders. */
function steady(next: GlanceItem[]): GlanceItem[] {
  const same =
    next.length === previous.length &&
    next.every((n, i) => {
      const p = previous[i];
      return n.id === p.id && n.source === p.source && n.title === p.title && n.text === p.text && n.code === p.code && n.time === p.time && n.iconUri === p.iconUri && n.chat === p.chat && n.live === p.live && n.ride === p.ride && n.Icon === p.Icon && n.done?.label === p.done?.label && n.progress === p.progress && n.media === p.media;
    });
  if (!same) previous = next;
  return previous;
}

/** Everything worth a glance now (see buildGlance). While `enabled` and Tiles is showing it keeps the shade and calendar current. */
export function useGlanceItems(enabled: boolean): GlanceItem[] {
  const chats = useMessagesStore((s) => s.chats);
  const everyCard = useRootStore((s) => s.cards);
  const disabledWidgets = useRootStore((s) => s.disabledWidgets);
  // A switched-off widget's cards say nothing (and ask nothing) here either.
  const cards = useMemo(() => everyCard.filter((c) => !disabledWidgets.includes(c.type)), [everyCard, disabledWidgets]);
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
  const smsOn = useUiStore((s) => s.smsCodes);
  const [smsCodes, setSmsCodes] = useState<SmsCode[]>([]);

  const wantsShade = !off.includes('messages') || !off.includes('codes') || !off.includes('parcels') || !off.includes('calls') || (!off.includes('apps') && glanceApps.length > 0);
  const wantsCalendar = !off.includes('calendar');
  // Read with the Calendar card's own settings: the two share a cache, and would otherwise keep reading it over each other.
  const { hiddenCalendarIds: hiddenCalendars, hideAllDay } = (everyCard.find((c) => c.type === 'calendar')?.data ?? {}) as { hiddenCalendarIds?: string[]; hideAllDay?: boolean };
  const live = active && onTiles && enabled;
  useEffect(() => {
    if (!live || !wantsShade) return;
    const load = () => {
      void useMessagesStore.getState().refresh();
      void getActiveNotifications().then(setNotifs);
      setSmsCodes(smsOn ? getSmsCodes() : []);
    };
    load();
    return onNotificationsChanged(load);
  }, [live, wantsShade, smsOn]);
  // Keep progress and timers current while a live card can be seen.
  useLivePolling(live && liveInGlance && liveNow.length > 0);
  // A Traffic card with a route: its drive times are looked at (paced by the card, every five minutes at most) while Tiles is showing.
  const trafficIds = off.includes('traffic') ? '' : cards.filter((c) => c.type === 'traffic' && !c.deactivated && (c.data as { to?: unknown }).to).map((c) => c.id).join(',');
  useEffect(() => {
    if (!live || !trafficIds) return;
    for (const id of trafficIds.split(',')) void refreshTraffic(id, true);
  }, [live, trafficIds, now]);
  const transTrackOn = useTransTrackOn();
  // Rides and leave alerts in the TransTrack app, once its card is on Root.
  const wantsRides = !off.includes('leave') && transTrackOn;
  useTransTrackWatch(live && wantsRides);
  const journeys = useTransTrackStore((s) => (wantsRides ? s.answer : null));
  const remote = useRemoteGlance(live, !off.includes('remote'), now);
  useEffect(() => {
    if (live && wantsCalendar) void refreshCalendarCache(hiddenCalendars ?? [], !!hideAllDay);
  }, [live, wantsCalendar, hiddenCalendars, hideAllDay, now]);

  const deskStatus = useDeskStore();
  const deskActivity = useDeskActivity();
  const wantsDesk = !off.includes('desk');
  const desk = useMemo(
    () =>
      wantsDesk
        ? deskGlance(deskStatus, deskActivity, now, {
            open: () => router.navigate('/desk'),
            turnOff: toggleDesk,
            copy: (text) => {
              haptics.step();
              copyFromDesk(text, looksSecret(text.trim()));
              toast('Copied');
            },
            visit: (url) => void Linking.openURL(url),
          })
        : NO_DESK,
    [wantsDesk, deskStatus, deskActivity, now],
  );

  const newer = useUpdateStore((s) => updateFor(s)?.version ?? null);
  const step = useUpdateStore((s) => s.step);
  // In steps, as each one works all of this out again.
  const getting = useUpdateStore((s) => (s.getting === null ? null : Math.floor(s.getting * 20) / 20));
  const said = useUpdateStore((s) => s.said);
  const have = useUpdateStore((s) => s.have);
  const update = useMemo(() => updateGlance({ newer, getting, step, said, have, now }), [newer, getting, step, said, have, now]);

  return useMemo(
    () =>
      steady(buildGlance({
        now,
        off,
        cards,
        events,
        notifs,
        smsCodes,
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
        desk,
        update,
        openUpdate: updateFromGlance,
        openNews: () => {
          useUpdateStore.setState({ have: null });
          useChangelogStore.getState().setOpen(true);
        },
        copy: (code) => {
          haptics.step();
          void Clipboard.setStringAsync(code);
          toast('Code copied');
        },
        rides: currentRides(journeys, now),
        remote,
        leave: currentLeave(journeys, now),
        open: (key) => void openNotification(key),
      })),
    [now, off, cards, events, notifs, smsCodes, chats, liveNow, liveInGlance, media, mediaInGlance, glanceApps, installed, journeys, remote, desk, update],
  );
}
