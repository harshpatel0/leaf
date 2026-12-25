import type { ExpoCalendar, ExpoCalendarEvent } from 'expo-calendar';

import { tell } from '../ui/link/link';

import { call, onPhone } from './phone';

/** The phone's calendars. An event opens in its calendar app, there. */
export const getCalendarPermissions = () => call<{ granted: boolean }>('calendar.permission');

export async function requestCalendarPermissions() {
  tell('Leaf can’t see your calendar yet. Allow it on your phone, from the Calendar card.');
  return getCalendarPermissions();
}

export const getCalendars = () => call<ExpoCalendar[]>('calendar.list');

export async function listEvents(calendars: (string | ExpoCalendar)[], from: Date, to: Date) {
  const ids = calendars.map((c) => (typeof c === 'string' ? c : c.id));
  const events = await call<ExpoCalendarEvent[]>('calendar.events', ids, from.getTime(), to.getTime());
  return events.map((event) => ({ ...event, openInCalendar: async () => onPhone('calendar.open', event.id) }));
}
