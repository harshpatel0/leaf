import * as Calendar from 'expo-calendar';
import * as Location from 'expo-location';

import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useRootStore, type WidgetType } from '@/data/rootStore';
import type { DeskPermission } from '@/desk/format';
import { AskError } from '@/external/question';
import { currentFix } from '@/location/locationStore';
import { launchApp } from '@/native/apps';
import { listPacks, pickWord, searchPack } from '@/native/dictionary';
import * as Notifications from '@/native/notifications';
import { askToAct, openTransTrack, readFeed } from '@/native/transtrack';
import { getUsageMinutes, hasUsageAccess } from '@/native/usageStats';

/**
 * What some cards need from the phone itself, for when they're on a computer. There, Leaf's card code runs as it is, and its
 * native modules ask here instead (desktop/shims). A computer can only ask for what a card on Root is showing anyway.
 */
interface Call {
  /** At least one of these is on Root. */
  cards: WidgetType[];
  /** It does something, or shows what this covers. */
  needs?: DeskPermission;
  /** Its arguments come from the computer: check them. */
  run: (...args: unknown[]) => unknown;
}

const text = (value: unknown): string => {
  if (typeof value !== 'string' || value.length > 2000) throw new AskError('Update Leaf or LeafDesk');
  return value;
};
const orNull = (value: unknown): string | null => (value === null || value === undefined ? null : text(value));
const number = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new AskError('Update Leaf or LeafDesk');
  return value;
};
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.slice(0, 2000).map(text) : []);

const MEDIA = ['play', 'pause', 'next', 'previous', 'stop', 'seek'];
const PLACES: WidgetType[] = ['gps', 'weather', 'traffic', 'flight'];
/** A computer has no use for more of a calendar than this at once. */
const LONGEST_MS = 100 * 86_400_000;

async function events(ids: string[], from: number, to: number) {
  const calendars = (await Calendar.getCalendars()).filter((c) => ids.includes(c.id));
  if (calendars.length === 0) return [];
  const found = await Calendar.listEvents(calendars, new Date(from), new Date(Math.min(to, from + LONGEST_MS)));
  return found.map(({ id, title, startDate, endDate, allDay, location, calendarId }) => ({ id, title, startDate, endDate, allDay, location, calendarId }));
}

const permission = ({ granted, canAskAgain }: { granted: boolean; canAskAgain: boolean }) => ({ granted, canAskAgain, status: granted ? 'granted' : 'denied', expires: 'never' });

const CALLS: Record<string, Call | undefined> = {
  'calendar.permission': { cards: ['calendar'], run: async () => permission(await Calendar.getCalendarPermissions()) },
  'calendar.list': {
    cards: ['calendar'],
    run: async () => (await Calendar.getCalendars()).map(({ id, title, color, isVisible, isPrimary }) => ({ id, title, color, isVisible, isPrimary })),
  },
  'calendar.events': { cards: ['calendar'], run: (ids, from, to) => events(texts(ids), number(from), number(to)) },
  'calendar.open': {
    cards: ['calendar'],
    needs: 'edit',
    run: async (id) => {
      await (await Calendar.ExpoCalendarEvent.get(text(id))).openInCalendar();
    },
  },

  'location.permission': { cards: PLACES, run: async () => permission(await Location.getForegroundPermissionsAsync()) },
  'location.fix': { cards: PLACES, run: (maxAgeMs, accuracyM) => currentFix({ maxAgeMs: maxAgeMs === null ? Infinity : number(maxAgeMs), accuracyM: accuracyM === null ? Infinity : number(accuracyM) }) },
  'location.name': { cards: PLACES, run: (latitude, longitude) => Location.reverseGeocodeAsync({ latitude: number(latitude), longitude: number(longitude) }) },

  'usage.access': { cards: ['screentime'], run: hasUsageAccess },
  'usage.minutes': { cards: ['screentime'], run: (packages, since) => getUsageMinutes(texts(packages), number(since)) },
  'apps.list': { cards: ['screentime', 'media', 'messagereminders'], run: () => useInstalledAppsStore.getState().apps },
  'apps.launch': { cards: ['media', 'messagereminders', 'screentime'], needs: 'edit', run: (name, activity) => launchApp(text(name), orNull(activity)) },

  'transtrack.read': { cards: ['transtrack'], run: (path) => readFeed(text(path)) },
  'transtrack.act': { cards: ['transtrack'], needs: 'edit', run: (action, id) => askToAct(text(action), text(id)) },
  'transtrack.open': { cards: ['transtrack'], needs: 'edit', run: (link) => openTransTrack(orNull(link)) },

  'dictionary.packs': { cards: ['dictionary'], run: listPacks },
  'dictionary.search': { cards: ['dictionary'], run: (language, query, limit) => searchPack(text(language), text(query), Math.min(number(limit), 100)) },
  'dictionary.pick': { cards: ['dictionary'], run: (language, seed, explicit) => pickWord(text(language), number(seed), explicit === true) },

  'notifications.access': { cards: ['media', 'messagereminders'], run: Notifications.hasNotificationAccess },
  'notifications.open': { cards: ['media', 'messagereminders'], needs: 'edit', run: (key) => Notifications.openNotification(text(key)) },
  // `capturedAt` is by this phone's clock, so it goes as how long ago that was.
  'media.sessions': { cards: ['media'], run: async () => (await Notifications.getMediaSessions()).map((s) => ({ ...s, capturedAt: Date.now() - s.capturedAt })) },
  'media.notes': { cards: ['media'], run: Notifications.getMediaNotifications },
  'media.command': {
    cards: ['media'],
    needs: 'edit',
    run: (session, command, argument) => {
      if (!MEDIA.includes(text(command))) throw new AskError('Update Leaf or LeafDesk');
      return Notifications.mediaCommand(text(session), command as Notifications.MediaCommand, argument === null || argument === undefined ? null : number(argument));
    },
  },
  'media.custom': { cards: ['media'], needs: 'edit', run: (session, action) => Notifications.mediaCustomAction(text(session), text(action)) },
  // Only the media app's own buttons, such as Like: other notifications are answered with the `notifications` permission.
  'media.press': {
    cards: ['media'],
    needs: 'edit',
    run: async (key, index) => {
      const notes = await Notifications.getMediaNotifications();
      return notes.some((note) => note.key === key) && Notifications.invokeNotificationAction(text(key), number(index));
    },
  },
};

export async function runCall(name: unknown, args: unknown, may: DeskPermission[]): Promise<unknown> {
  const call = typeof name === 'string' && Object.hasOwn(CALLS, name) ? CALLS[name] : undefined;
  if (!call || !Array.isArray(args)) throw new AskError('Update Leaf or LeafDesk');
  const { cards, disabledWidgets } = useRootStore.getState();
  if (!cards.some(({ type }) => call.cards.includes(type) && !disabledWidgets.includes(type))) throw new AskError('That card is no longer on your phone');
  if (call.needs && !may.includes(call.needs)) throw new AskError('This computer can only look. You can change that in Leaf’s settings');
  return (await call.run(...args)) ?? null;
}
