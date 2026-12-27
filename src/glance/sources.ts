import { AppWindow, Globe, CalendarDays, Car, CloudLightning, CloudRain, Download, Footprints, Hourglass, KeyRound, ListChecks, MessageCircle, Monitor, Package, Music, PhoneMissed, Radio, Sun, TrainFront, Trophy, Wind } from 'lucide-react-native';
import type { ComponentType } from 'react';

import type { RootCard } from '@/data/rootStore';
import { sourceName } from '@/external/store';
import type { RemoteGlance } from '@/external/glance';
import { iconNamed } from '@/external/icons';
import type { DeskItems } from '@/glance/desk';
import { specFor } from '@/live/ownLiveUpdates';
import type { NativeActiveNotification, NativeLiveNotification, NativeMediaSession, NativeMessageNotification, SmsCode } from '@/native/notifications';
import { openTransTrack } from '@/native/transtrack';
import { daysLabel, daysUntil } from '@/root/widgets/CountdownWidget';
import { pickedWay, type TrafficData } from '@/root/widgets/traffic/model';
import { whenLabel as todoWhen, todoLists } from '@/root/widgets/TodoWidget';
import { whenLabel as eventWhen, type UpcomingEvent } from '@/root/widgets/calendar/upcoming';
import type { Forecast, Place } from '@/root/widgets/weather/api';
import { act } from '@/transtrack/act';
import { LEAVE_LINK, leaveTitle, rideLink } from '@/transtrack/describe';
import type { LeaveAlert, Ride } from '@/transtrack/feed';
import { alreadyShown, rideLines, ridePhase, rideShort } from '@/transtrack/ride';
import type { UpdateGlance } from '@/updates/glance';
import { cleanArtist } from '@/utils/mediaArtist';
import { formatClock } from '@/utils/formatTime';
import { GAP } from '@/utils/gap';

type Icon = ComponentType<{ size: number; color: string }>;

/** What can appear in At a Glance. Each one can be switched off (Settings → At a Glance). */
export const GLANCE_SOURCES = [
  { id: 'messages', label: 'Messages', description: 'Your newest chats: tap to reply', Icon: MessageCircle },
  { id: 'calls', label: 'Missed calls', description: 'Who rang while you were away: tap to open it', Icon: PhoneMissed },
  { id: 'codes', label: 'Verification codes', description: 'A code from a text or app, for ten minutes: tap to copy it', Icon: KeyRound },
  { id: 'parcels', label: 'Parcel tracking', description: 'Out for delivery, arriving today, delivered', Icon: Package },
  { id: 'leave', label: 'Trains and buses', description: 'Leave alerts and the ride you are on, from TransTrack', Icon: TrainFront },
  { id: 'calendar', label: 'Calendar', description: 'The event on now, or starting within 15 minutes', Icon: CalendarDays },
  { id: 'todos', label: 'To-dos', description: 'Tasks due within the hour, or overdue', Icon: ListChecks },
  { id: 'countdowns', label: 'Countdowns', description: 'Events within three days', Icon: Hourglass },
  { id: 'weather', label: 'Weather', description: 'Rain or a thunderstorm coming, high UV, strong wind', Icon: CloudRain },
  { id: 'apps', label: 'Other apps', description: 'Notifications from apps you choose, even ones that do not work with Leaf', Icon: AppWindow },
  { id: 'sports', label: 'Sports', description: 'A live game on your Sports card', Icon: Trophy },
  { id: 'live', label: 'Live notifications', description: 'Downloads, timers, rides and other live updates as full cards, with their progress along the bottom. Off: they stay in Root', Icon: Radio },
  { id: 'traffic', label: 'Traffic', description: 'Heavy traffic or a road closure on the route set on your Traffic card', Icon: Car },
  { id: 'media', label: 'Now playing', description: 'What is playing, with its cover: tap for the player, hold to go to the Media card in Root', Icon: Music },
  { id: 'desk', label: 'LeafDesk', description: 'Which computer is connected, what it’s doing, and text copied on it', Icon: Monitor },
  { id: 'update', label: 'Leaf updates', description: 'When a newer Leaf is out, and what’s new once you have it', Icon: Download },
  { id: 'remote', label: 'External cards', description: 'What cards from servers and other apps have for you', Icon: Globe },
] as const;

export type GlanceSourceId = (typeof GLANCE_SOURCES)[number]['id'];

export interface GlanceItem {
  id: string;
  source: GlanceSourceId;
  title: string;
  text?: string;
  Icon: Icon;
  /** The app's own icon, shown instead of Icon. */
  iconUri?: string | null;
  /** Tap does this (default: nothing). */
  onPress?: () => void;
  /** A verification code: shown on boxed digits instead of the title. */
  code?: string;
  /** When it happened (ms), for ordering on the pulled-down At a Glance; none means now. */
  time?: number;
  /** A chat: the front card lets you reply. */
  chat?: NativeMessageNotification;
  /** A live notification: the front card is shown in full, with its buttons and progress bar. */
  live?: NativeLiveNotification;
  /** What is playing: the front card opens out into the player. */
  media?: NativeMediaSession;
  /** A ride in TransTrack: opened out, it is drawn as TransTrack draws it. */
  ride?: Ride;
  /** A second button when opened out. */
  done?: { label: string; run: () => void };
  /** What the button for `onPress` says (default: Open). */
  pressLabel?: string;
  /** How far along it is, from 0 to 1: a bar along the bottom. */
  progress?: number;
  /** What makes it news again once swiped away; none: its title and text. */
  sig?: string;
}

export interface GlanceInput {
  now: number;
  off: string[];
  cards: RootCard[];
  events: UpcomingEvent[];
  notifs: NativeActiveNotification[];
  /** Codes read straight from incoming texts (Settings -> Read codes from texts), because Android hides them from notifications. */
  smsCodes: SmsCode[];
  chats: NativeMessageNotification[];
  /** Live notifications, and whether they are shown here (Settings) rather than in Root. */
  live: NativeLiveNotification[];
  liveInGlance: boolean;
  /** What is playing, and whether it is shown here (Settings). */
  media: NativeMediaSession | null;
  mediaInGlance: boolean;
  /** Apps forwarded by the user (package names), and how to show one. */
  apps: string[];
  appInfo: (packageName: string) => { label: string; iconUri: string | null };
  /** Rides in progress in the TransTrack app. */
  rides: Ride[];
  /** What remote cards have. */
  remote: RemoteGlance[];
  /** Its leave alerts that are on now. */
  leave: LeaveAlert[];
  /** What LeafDesk has (src/glance/desk.ts). */
  desk: DeskItems;
  /** A newer Leaf, or the one you now have (src/updates/glance.ts), and what it opens. */
  update: UpdateGlance | null;
  openUpdate: () => void;
  openNews: () => void;
  /** Copy a code (given by the caller, which owns the clipboard). */
  copy: (code: string) => void;
  open: (key: string) => void;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const CODE_WORDS = /\b(code|otp|verification|verify|passcode|one[- ]time|security|2fa|sign[- ]?in|log[- ]?in)\b/i;
const CODE_DIGITS = /\b(\d{3}[- ]\d{3}|\d{4,8})\b/;
const PARCEL_WORDS = /out for delivery|arriving today|arrives today|has been delivered|was delivered|delivered to|on its way|on the way|parcel|package|your order|shipped|dispatched|delivery/i;
const COURIERS = /auspost|dhl|fedex|\.ups|amazon\.shopping|aliexpress|temu|shein|sendle|startrack|aramex|royalmail|usps/i;
const TEN_MIN = 10 * MIN;

/** Android itself (USB connected, charging, debugging...): never news. */
const SYSTEM = /^(android|com\.android\.(systemui|settings|providers\.\w+|shell|bluetooth|nfc))$/;
const LIVE_CATEGORIES = ['transport', 'progress', 'service', 'status', 'sys', 'navigation', 'alarm', 'stopwatch', 'workout'];
/** An ordinary one-off notification: not ongoing, not a media/progress/live-update one (those are not news). */
const plain = (n: NativeActiveNotification) => !SYSTEM.test(n.packageName) && !n.isOngoing && !LIVE_CATEGORIES.includes(n.category ?? '') && !liveSignal(n);
/** Android's own progress extras, which can be on any notification (even Gmail's) without a bar: not a sign of a live update. */
const LEGACY_PROGRESS_KEYS = /^android\.progress(Max|Indeterminate)?$/;
/** A real progress bar (a max above zero, or an indeterminate one) or an Android 16 live update. A progress of 0 with no max is just an unset extra. */
const liveSignal = (n: NativeActiveNotification) =>
  (n.progressMax ?? 0) > 0 || n.progressIndeterminate || Object.keys(n.liveUpdateExtras ?? {}).some((k) => !LEGACY_PROGRESS_KEYS.test(k));
/** Categories that are never news, even from an app the user picked. Others (status, sys, ...) are common on ordinary banking and email alerts. */
const NEVER_NEWS = ['transport', 'progress', 'service', 'navigation', 'alarm', 'stopwatch', 'workout'];
/** A notification from an app the user picked: shown unless it is ongoing, media/progress-like or a live update. */
export const pickedPlain = (n: NativeActiveNotification) => !SYSTEM.test(n.packageName) && !n.isOngoing && !NEVER_NEWS.includes(n.category ?? '') && !liveSignal(n);
/** The text to show: many apps leave `text` empty and use the expanded text or the sub-text. */
export const textOf = (n: NativeActiveNotification) => n.text || n.bigText || n.subText || null;

/** The notification's text, joined. */
const body = (n: NativeActiveNotification) => `${n.title ?? ''} ${n.text ?? ''}`;

/** What Android shows a listener in place of a one-time code it is hiding. */
const REDACTED = /sensitive notification content hidden/i;

/** Codes read from texts, except any a notification already showed. */
function smsCodeItems(i: GlanceInput, seen: Set<string>): GlanceItem[] {
  return i.smsCodes
    .filter((c) => i.now - c.time < TEN_MIN && !seen.has(c.code.replace(/[- ]/g, '')))
    .map((c) => ({
      id: `sms:${c.time}:${c.code}`,
      source: 'codes' as const,
      title: c.code,
      code: c.code,
      text: `${c.sender || 'Text message'}. Tap to copy`,
      Icon: KeyRound,
      time: c.time,
      onPress: () => i.copy(c.code.replace(/[- ]/g, '')),
    }));
}

function codes(i: GlanceInput): GlanceItem[] {
  return i.notifs
    .filter((n) => plain(n) && i.now - n.postTime < TEN_MIN && CODE_WORDS.test(body(n)))
    .flatMap((n) => {
      const code = CODE_DIGITS.exec(n.text ?? '')?.[1] ?? CODE_DIGITS.exec(body(n))?.[1];
      return code ? [{ id: `code:${n.key}`, source: 'codes' as const, title: code, code, text: `${n.title ?? 'Verification code'}. Tap to copy`, Icon: KeyRound, time: n.postTime, iconUri: i.appInfo(n.packageName).iconUri, onPress: () => i.copy(code.replace(/[- ]/g, '')) }] : [];
    });
}

const MISSED = /missed/i;

/** A missed call still waiting in the shade: the caller, and how long ago. */
function calls(i: GlanceInput): GlanceItem[] {
  return i.notifs
    .filter((n) => !n.isOngoing && (n.category === 'missed_call' || (n.category === 'call' && MISSED.test(body(n)))))
    .sort((a, b) => b.postTime - a.postTime)
    .map((n) => {
      // Dialers put "Missed call" in the title and the caller in the text, or the other way round.
      const who = (MISSED.test(n.title ?? '') ? n.text : n.title) || 'Unknown caller';
      const mins = Math.max(0, Math.round((i.now - n.postTime) / MIN));
      const ago = mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`;
      return { id: `call:${n.key}`, source: 'calls' as const, title: who, text: `Missed call ${ago}`, Icon: PhoneMissed, time: n.postTime, iconUri: i.appInfo(n.packageName).iconUri, onPress: () => i.open(n.key) };
    });
}

/** Deliveries - except one already showing as a code (`asCodes`: its ids), so it isn't there twice. */
function parcels(i: GlanceInput, asCodes: Set<string>): GlanceItem[] {
  return i.notifs
    .filter((n) => plain(n) && !asCodes.has(`code:${n.key}`) && n.category !== 'msg' && n.category !== 'call' && (COURIERS.test(n.packageName) || PARCEL_WORDS.test(body(n))) && (n.title || n.text))
    .map((n) => ({ id: `parcel:${n.key}`, source: 'parcels' as const, title: n.title ?? 'Parcel', text: n.text ?? undefined, Icon: Package, time: n.postTime, iconUri: i.appInfo(n.packageName).iconUri, onPress: () => i.open(n.key) }));
}

/** The weather card to use: one following you, else the first. Skips a stale forecast. */
function forecastOf(cards: RootCard[], now: number): { forecast: Forecast; place: Place } | null {
  const all = cards.filter((c) => c.type === 'weather' && !c.deactivated).map((c) => c.data as { place?: Place; forecast?: Forecast });
  const hit = all.find((d) => d.place?.here && d.forecast) ?? all.find((d) => d.place && d.forecast);
  return hit?.place && hit.forecast && now - hit.forecast.fetchedAt < 3 * HOUR ? { forecast: hit.forecast, place: hit.place } : null;
}

function weather(i: GlanceInput): GlanceItem[] {
  const hit = forecastOf(i.cards, i.now);
  if (!hit) return [];
  const { forecast: f, place } = hit;
  const out: GlanceItem[] = [];
  const where = place.here ? '' : ` in ${place.name}`;
  const nowS = i.now / 1000;
  const hours = f.hourly.time.map((t, n) => ({ t, rain: f.hourly.rain[n], wind: f.hourly.wind[n] })).filter((h) => h.t + 3600 > nowS && h.t < nowS + 6 * 3600);
  if ((f.daily.code[0] ?? 0) >= 95 && f.daily.time[0] * 1000 + 24 * HOUR > i.now) {
    out.push({ id: 'wx:storm', source: 'weather', title: `Thunderstorms today${where}`, text: 'Best to stay indoors if you can', Icon: CloudLightning });
  }
  const wet = hours.find((h) => h.t < nowS + 3 * 3600 && h.rain >= 60);
  if (wet) out.push({ id: 'wx:rain', source: 'weather', title: `Rain likely${where}`, text: wet.t <= nowS ? `${wet.rain}% chance right now` : `${wet.rain}% chance around ${formatClock(wet.t * 1000)}`, Icon: CloudRain });
  const uv = f.daily.uvMax?.[0] ?? 0;
  const sunrise = f.daily.sunrise?.[0];
  const sunset = f.daily.sunset?.[0];
  if (uv >= 8 && sunrise !== undefined && sunset !== undefined && nowS > sunrise && nowS < sunset) {
    out.push({ id: 'wx:uv', source: 'weather', title: `UV ${Math.round(uv)} today${where}`, text: 'Sunscreen and a hat', Icon: Sun });
  }
  const windy = Math.max(0, ...hours.map((h) => h.wind));
  if (windy >= 50) out.push({ id: 'wx:wind', source: 'weather', title: `Strong wind${where}`, text: `Up to ${Math.round(windy)} km/h in the next few hours`, Icon: Wind });
  return out;
}

function calendar(i: GlanceInput): GlanceItem[] {
  return i.events
    .filter((e) => !e.allDay && e.end > i.now && e.start - i.now <= 15 * MIN)
    .slice(0, 2)
    .map((e) => ({ id: `cal:${e.title}:${e.start}`, source: 'calendar' as const, title: e.title, text: eventWhen(e, i.now), Icon: CalendarDays, time: e.start }));
}

function todos(i: GlanceInput): GlanceItem[] {
  return i.cards
    .filter((c) => c.type === 'todo' && !c.deactivated)
    .flatMap((c) => todoLists(c.data).flatMap((l) => l.items))
    .filter((t) => !t.done && t.at !== undefined && t.at - i.now < HOUR && i.now - t.at < 12 * HOUR)
    .sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
    .slice(0, 2)
    .map((t) => ({ id: `todo:${t.id}`, source: 'todos' as const, title: t.text, text: t.at! <= i.now ? `Was due ${todoWhen(t.at!, i.now)}` : `Due ${todoWhen(t.at!, i.now)}`, Icon: ListChecks, time: t.at }));
}

function countdowns(i: GlanceInput): GlanceItem[] {
  return i.cards
    .filter((c) => c.type === 'countdown' && !c.deactivated)
    .flatMap((c) => ((c.data as { events?: { id: string; name: string; date: string }[] }).events ?? []))
    .map((e) => ({ e, days: daysUntil(e.date, i.now) }))
    .filter(({ days }) => days >= 0 && days <= 3)
    .sort((a, b) => a.days - b.days)
    .map(({ e, days }) => {
      const label = daysLabel(days);
      return { id: `cd:${e.id}`, source: 'countdowns' as const, title: e.name, text: `${label.big} ${label.small}`.trim(), Icon: Hourglass };
    });
}

/** What a card already says in its live notification (a live game), reused as is. */
function fromSpecs(i: GlanceInput, type: 'sports', source: 'sports', Icon: Icon): GlanceItem[] {
  return i.cards
    .filter((c) => c.type === type && !c.deactivated)
    .flatMap((c) => {
      const spec = specFor(c, i.now);
      return spec ? [{ id: `${type}:${c.id}`, source, title: spec.title, text: spec.text, Icon }] : [];
    });
}

/** The ride you're on in the TransTrack app: opened out, TransTrack's own ride card. */
function transTrackRides(i: GlanceInput): GlanceItem[] {
  return i.rides.map((ride) => ({
    id: `ride:${ride.id}`,
    source: 'leave' as const,
    title: rideShort(ride, i.now),
    // The next stop says more than the stand, which leads the full card.
    text: rideLines(ride, i.now).find((line) => line !== ride.placeStand),
    Icon: TrainFront,
    ride,
    // Its minutes tick over: swiped away, it stays away until the ride moves on.
    sig: `ride:${ride.id}|${ridePhase(ride, i.now)}`,
    onPress: () => void openTransTrack(rideLink(ride.id)),
  }));
}

/** TransTrack's leave alerts, from their heads-up until it's too late to go. */
function transTrackLeave(i: GlanceInput): GlanceItem[] {
  return i.leave.map((alert) => ({
    id: `leave:${alert.id}`,
    source: 'leave' as const,
    title: leaveTitle(alert, i.now),
    text: alert.text,
    Icon: Footprints,
    time: alert.leaveAt,
    onPress: () => void openTransTrack(LEAVE_LINK),
    done: { label: 'Done for today', run: () => void act('leaveDone', alert.id) },
  }));
}

/** Notifications from the apps the user picked, whatever they are. Ones already shown as a code, parcel or chat are left out. */
function fromApps(i: GlanceInput, shown: Set<string>): GlanceItem[] {
  // A bundle's summary ("3 new emails") would repeat its children, so it is left out when any child from that app is listed.
  const hasChild = new Set(i.notifs.filter((n) => !n.isGroupSummary).map((n) => n.packageName));
  return i.notifs
    .filter((n) => i.apps.includes(n.packageName) && pickedPlain(n) && (n.title || textOf(n)) && !shown.has(`${n.key}`) && !(n.isGroupSummary && hasChild.has(n.packageName)))
    .sort((a, b) => b.postTime - a.postTime)
    .map((n) => {
      const app = i.appInfo(n.packageName);
      const text = textOf(n);
      return { id: `app:${n.key}`, source: 'apps' as const, title: n.title || text || app.label, text: n.title ? [app.label, text].filter(Boolean).join(GAP) : (text ? app.label : undefined), Icon: AppWindow, time: n.postTime, iconUri: app.iconUri, chat: i.chats.find((c) => c.key === n.key), onPress: () => i.open(n.key) };
    });
}

/** Live notifications (downloads, timers, rides), each shown in full when in front. */
function liveItems(i: GlanceInput): GlanceItem[] {
  // A ride or leave alert of TransTrack's that has its own item here isn't shown as its notification too.
  const trains = !i.off.includes('leave');
  const showing = { rides: trains && i.rides.length > 0, leave: trains && i.leave.length > 0 };
  return i.live.filter((n) => !alreadyShown(n, showing)).map((n) => ({
    id: `live:${n.key}`,
    source: 'live' as const,
    title: n.title || n.appLabel,
    text: n.text ?? undefined,
    Icon: Radio,
    iconUri: i.appInfo(n.packageName).iconUri,
    time: n.postTime,
    onPress: () => i.open(n.key),
    live: n,
  }));
}

/** What is playing (or last paused), with its cover. */
function nowPlaying(i: GlanceInput): GlanceItem[] {
  const m = i.media;
  if (!m) return [];
  const { artist } = cleanArtist(m.artist);
  return [{ id: 'media', source: 'media', title: m.title, text: artist ?? m.appLabel, Icon: Music, iconUri: m.artUri ?? i.appInfo(m.packageName).iconUri, media: m }];
}

/** Drive times older than this are not news (the card, or At a Glance on Tiles, refreshes them every few minutes). */
const TRAFFIC_FRESH_MS = 20 * MIN;

/**
 * A Traffic card with a route, when the drive on its way is slowed enough to matter: ten minutes or more, or five and a third
 * longer than with no traffic. Or a closed road along it. Needs live traffic (TomTom or Google); the free route has none.
 */
function traffic(i: GlanceInput): GlanceItem[] {
  return i.cards
    .filter((c) => c.type === 'traffic' && !c.deactivated)
    .flatMap((c) => {
      const data = c.data as TrafficData;
      const drive = data.to ? data.drives?.find((d) => d.wayId === pickedWay(data).id) : undefined;
      if (!data.to || !drive || drive.source === 'osm' || drive.freeSeconds == null || i.now - drive.fetchedAt > TRAFFIC_FRESH_MS) return [];
      const delay = Math.round((drive.seconds - drive.freeSeconds) / 60);
      const closed = drive.jams.some((j) => j.kind === 'closed');
      const heavy = delay >= 10 || (delay >= 5 && drive.seconds >= drive.freeSeconds * 1.33);
      if (!heavy && !closed) return [];
      const via = drive.via ? `${GAP}${drive.via}` : '';
      return [{
        id: `traffic:${c.id}`,
        source: 'traffic' as const,
        title: closed ? `Road closed on the way to ${data.to.name}` : `Heavy traffic to ${data.to.name}`,
        text: `${delay >= 2 ? `+${delay} min` : 'Delays'} on your route${via}`,
        Icon: Car,
        time: drive.fetchedAt,
      }];
    });
}

function messages(i: GlanceInput, skip: Set<string>, hideRedacted: boolean): GlanceItem[] {
  return [...i.chats]
    .reverse()
    .filter((c) => !skip.has(c.key))
    // A text Android hid a code from: the code is shown above, so the empty placeholder is left out.
    .filter((c) => !(hideRedacted && REDACTED.test(c.messages[c.messages.length - 1]?.text ?? "")))
    .map((chat) => {
      const last = chat.messages[chat.messages.length - 1];
      return { id: `chat:${chat.key}`, source: 'messages' as const, title: chat.title ?? chat.appLabel, text: last?.text || undefined, Icon: MessageCircle, time: last?.time, chat };
    });
}

/** What a remote card says is worth a glance. Where it's from is always said, and the server can't change that. */
const remotes = (i: GlanceInput): GlanceItem[] =>
  i.remote.map(({ cardId, server, entry, open, press }) => ({
    id: `remote:${cardId}:${entry.id}`,
    source: 'remote' as const,
    title: entry.title,
    text: [entry.text, sourceName(server)].filter(Boolean).join(GAP),
    Icon: iconNamed(entry.icon),
    iconUri: server.app ? i.appInfo(server.app.packageName).iconUri : undefined,
    time: entry.at ?? undefined,
    onPress: open,
    done: press && entry.button ? { label: entry.button.label, run: press } : undefined,
  }));

function updated(i: GlanceInput, { news, ...says }: UpdateGlance): GlanceItem {
  return { id: 'update', source: 'update', Icon: Download, onPress: news ? i.openNews : i.openUpdate, ...says };
}

/** Everything worth a glance now, most pressing first, without the sources switched off. */
export function buildGlance(i: GlanceInput): GlanceItem[] {
  const on = (id: GlanceSourceId) => !i.off.includes(id);
  const fromNotifs = on('codes') ? codes(i) : [];
  const fromTexts = on('codes') ? smsCodeItems(i, new Set(fromNotifs.map((c) => (c.code ?? '').replace(/[- ]/g, '')))) : [];
  const code = [...fromNotifs, ...fromTexts];
  // A text that is a code is shown as the code, not again as a chat.
  const codeKeys = new Set(fromNotifs.map((c) => c.id.slice(5)));
  const par = on('parcels') ? parcels(i, new Set(fromNotifs.map((c) => c.id))) : [];
  const missed = on('calls') ? calls(i) : [];
  const msgs = on('messages') ? messages(i, codeKeys, fromTexts.length > 0) : [];
  const shown = new Set([...codeKeys, ...missed.map((c) => c.id.slice(5)), ...par.map((p) => p.id.slice(7)), ...msgs.map((m) => m.id.slice(5))]);
  return [
    ...(on('desk') ? i.desk.first : []),
    ...(i.liveInGlance && on('live') ? liveItems(i) : []),
    ...(i.mediaInGlance && on('media') ? nowPlaying(i) : []),
    ...(on('traffic') ? traffic(i) : []),
    ...(on('leave') ? [...transTrackLeave(i), ...transTrackRides(i)] : []),
    ...code,
    ...(on('desk') ? i.desk.copied : []),
    ...missed,
    ...msgs,
    ...par,
    ...(on('desk') ? i.desk.running : []),
    ...(on('remote') ? remotes(i) : []),
    ...(on('apps') ? fromApps(i, shown) : []),
    ...(on('calendar') ? calendar(i) : []),
    ...(on('todos') ? todos(i) : []),
    ...(on('weather') ? weather(i) : []),
    ...(on('sports') ? fromSpecs(i, 'sports', 'sports', Trophy) : []),
    ...(on('countdowns') ? countdowns(i) : []),
    ...(on('update') && i.update ? [updated(i, i.update)] : []),
  ];
}
