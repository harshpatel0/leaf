import { sameData, type DeskAnswer, type DeskCard, type DeskLook, type DeskNotification, type DeskPermission, type DeskPhoneStatus, type ToDesk } from '@/desk/format';

import type { DeskEvent, Host } from './host';

const now = Date.now();
const day = 86_400_000;
const seconds = (t: number) => Math.floor(t / 1000);
const midnight = new Date().setHours(0, 0, 0, 0);
const days = [0, 1, 2, 3, 4, 5, 6];
const hours = Array.from({ length: 168 }, (_, i) => i);

const card = (type: DeskCard['type'], data: Record<string, unknown>, more: Partial<DeskCard> = {}): DeskCard => ({
  id: `sample_${type}`, type, collapsed: false, updatedAt: now - 1_500_000, data, ...more,
});

const cards = new Map<string, DeskCard>(
[
  card('weather', {
    place: { name: 'Perth', admin: 'Western Australia', country: 'Australia', latitude: -31.95, longitude: 115.86, timezone: 'Australia/Perth' },
    forecast: {
      fetchedAt: now, utcOffsetSeconds: 28_800, current: { temp: 31, code: 1, isDay: true },
      hourly: { time: hours.map((h) => seconds(midnight + h * 3_600_000)), temp: hours.map((h) => 24 + 8 * Math.sin(((h - 8) / 12) * Math.PI)), rain: hours.map(() => 5), wind: hours.map(() => 18) },
      daily: { time: days.map((d) => seconds(midnight + d * day)), max: [34, 36, 33, 29, 28, 30, 32], min: [19, 21, 20, 17, 16, 17, 18], code: [1, 0, 2, 61, 3, 1, 0], sunrise: days.map((d) => seconds(midnight + d * day + 18_600_000)), sunset: days.map((d) => seconds(midnight + d * day + 69_600_000)), uvMax: days.map(() => 11), rainMax: [5, 0, 10, 70, 30, 5, 0] },
    },
  }),
  card('notes', { pages: [{ id: 'p1', text: '# Boxing Day\n- Prawns\n- **Ice**\n- [ ] Charge the speaker' }, { id: 'p2', text: 'Gate code is on the fridge' }], page: 0 }, { collapsed: true }),
  card('todo', { lists: [{ id: 'l1', name: '', items: [{ id: 'a', text: 'Book the ferry', done: false, at: now + 7_200_000, alarmId: 'x' }, { id: 'b', text: 'Water the plants', done: false }, { id: 'c', text: 'Wrap presents', done: true }] }], list: 0 }),
  card('timer', { durationMs: 600_000, endsAt: now + 372_000 }),
  card('countdown', { events: [{ id: 'e1', name: 'New Year', date: '2027-01-01' }, { id: 'e2', name: 'Albany trip', date: '2027-01-16' }] }),
  card('calculator', {}),
  card('converter', {}, { collapsed: true }),
  card('worldtime', {}),
  card('gps', {}, { phoneOnly: { title: 'GPS', summary: 'Hay St, Perth' } }),
].map((c) => [c.id, c]));

const look: DeskLook = { theme: 'dark', accent: '#7CC4A4', accentTone: 'dark', surfaceStyle: 'classic', fontFamily: 'jost', seed: null };
const PHONE = 'sample';
let heard: (event: DeskEvent) => void = () => {};
let paired = !window.location.search.includes('unpaired');
let connected = true;
let may: DeskPermission[] = ['edit', 'notifications', 'clipboard'];
const status: DeskPhoneStatus = { battery: 82, charging: true, network: 'wifi', ringer: 'vibrate', doNotDisturb: false, freeGb: 41.3 };
let notifications: DeskNotification[] = [
  { key: 'chat', app: 'Messages', title: 'Sam', text: 'Bring the esky?', time: now - 240_000, canReply: true, actions: [{ index: 1, title: 'Mark as read' }], messages: [{ sender: 'Sam', text: 'Still on for tomorrow?', time: now - 300_000 }, { sender: null, text: 'Yep, 11ish', time: now - 280_000 }, { sender: 'Sam', text: 'Bring the esky?', time: now - 240_000 }] },
  { key: 'mail', app: 'Email', title: 'Your ferry booking', text: 'Rottnest Island, 27 December', time: now - 3_600_000, canReply: false, actions: [] },
];
let kept: string | null = null;

// What the pretend phone and computer were asked to do, for checking.
const copied: string[] = [];
const answers: DeskAnswer[] = [];
const shown: string[] = [];
let clipboard = '';
let sharing = false;

const say = (message: ToDesk) => heard({ event: 'message', phone: PHONE, message: JSON.parse(JSON.stringify(message)) as ToDesk });
const sayNotifications = (changed: DeskNotification[]) => say({ t: 'notifications', order: notifications.map((n) => n.key), changed });
const sayAll = () => {
  say({ t: 'hello', may, look });
  say({ t: 'phone', status });
  if (may.includes('notifications')) sayNotifications(notifications);
  say({ t: 'cards', order: [...cards.keys()], changed: [...cards.values()] });
};
const put = (id: string, data: Record<string, unknown>) => {
  const old = cards.get(id) as DeskCard;
  cards.set(id, { ...old, data: { ...old.data, ...data }, updatedAt: Math.max(Date.now(), old.updatedAt + 1) });
  if (connected) say({ t: 'cards', order: [...cards.keys()], changed: [cards.get(id) as DeskCard] });
};

/** A made-up phone, for working on LeafDesk in a browser. It answers as src/desk/applyEdit.ts does, without the alarms. */
export const sampleHost: Host = {
  phones: async () => (paired ? [{ id: PHONE, name: 'Pixel (sample)', connected }] : []),
  beginPairing: async () => ({ qr: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path d="M0 0h2v2H0zM3 3h1v1H3z"/></svg>', seconds: 300 }),
  cancelPairing: async () => {},
  tryAddress: async () => {
    paired = true;
    heard({ event: 'paired', phone: PHONE, name: 'Pixel (sample)' });
  },
  send: async (_phone, message) => {
    if (!connected) return false;
    setTimeout(() => {
      if (message.t === 'refresh') return sayAll();
      if (message.t === 'clip') return void copied.push(message.text);
      if (message.t === 'answer') {
        answers.push(message);
        if (message.do === 'dismiss' || message.do === 'reply') notifications = notifications.filter((n) => n.key !== message.key);
        return sayNotifications([]);
      }
      const card = cards.get(message.card);
      if (!card) return say({ t: 'result', id: message.id, ok: false, clash: false, message: 'That card is no longer on your phone' });
      const fields = [...Object.keys(message.set), ...message.unset];
      if (card.updatedAt !== message.base && fields.some((f) => !sameData(card.data[f], message.was[f]))) {
        return say({ t: 'result', id: message.id, ok: false, clash: true, message: 'This card changed on your phone too' });
      }
      put(card.id, { ...message.set, ...Object.fromEntries(message.unset.map((f) => [f, undefined])) });
      say({ t: 'result', id: message.id, ok: true });
    }, 50);
    return true;
  },
  unpair: async () => {
    paired = false;
    heard({ event: 'unpaired', phone: PHONE });
  },
  cached: async () => kept,
  keep: async (_phone, json) => void (kept = json),
  notify: async (title, body) => void shown.push(`${title}: ${body}`),
  shareCopies: async (on) => void (sharing = on),
  copy: async (text) => void (clipboard = text),
  listen: async (listener) => {
    heard = listener;
    // To play the phone's part from the browser's console.
    Object.assign(window, {
      samplePhone: {
        cards, put, copied, answers, shown,
        here: () => ({ clipboard, sharing }),
        clip: (text: string) => say({ t: 'clip', text }),
        copy: (text: string) => sharing && heard({ event: 'copied', text }),
        post: (n: DeskNotification) => {
          notifications = [n, ...notifications.filter((o) => o.key !== n.key)];
          sayNotifications([n]);
        },
        connect: (on: boolean) => {
          connected = on;
          heard(on ? { event: 'connected', phone: PHONE, name: 'Pixel (sample)' } : { event: 'disconnected', phone: PHONE });
          if (on) sayAll();
        },
        allow: (permissions: DeskPermission[]) => {
          may = permissions;
          sayAll();
        },
      },
    });
  },
};
