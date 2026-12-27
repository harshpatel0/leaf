/** Who's messaging, what's playing and what else is waiting. */
import type { NativeActiveNotification, NativeLiveNotification, NativeMediaSession, NativeMessageNotification } from '@/native/notifications';

import { drawn, pkg } from './apps';
import { changed } from './changes';

const MIN = 60_000;
const now = Date.now();

const face = (letter: string, back: string) =>
  drawn(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="${back}"/><text x="48" y="64" font-family="sans-serif" font-size="46" font-weight="600" text-anchor="middle" fill="#fff">${letter}</text></svg>`);

type Said = [string | null, string, number];
const chat = (title: string, iconUri: string, said: Said[]): NativeMessageNotification => ({
  key: `chat:${title}`, packageName: pkg('WhatsApp'), appLabel: 'WhatsApp', title, isGroup: false, postTime: said[said.length - 1][2], iconUri, canReply: true,
  messages: said.map(([sender, text, time]) => ({ sender, text, time, mime: null, uri: null })),
  actions: [{ index: 1, title: 'Mark as read' }],
});
const mia = (said: Said[]) => chat('Mia', face('M', '#c06b4e'), said);
const FIRST: Said[] = [['Mia', 'Are we still on for the beach?', now - 9 * MIN], [null, 'Yep, about 10', now - 7 * MIN]];

export const chats = new Map<string, NativeMessageNotification>();
export const tellChats = (): void => changed('onNotificationsChanged');

/** Mia's message arrives, once. */
export function messageArrives(): void {
  if (chats.has('chat:Mia')) return;
  chats.set('chat:Mia', mia([...FIRST, ['Mia', 'Shall I bring the esky?', Date.now()]]));
  tellChats();
}

/** Someone wrote just now. */
export function saysHello(name: string, text: string): void {
  chats.set(`chat:${name}`, chat(name, face(name[0], '#5b7fa6'), [[name, text, Date.now()]]));
}

/** What you sent shows up in the chat, and it goes a moment later as it does on a phone. Mia has something to say to that. */
export function reply(key: string, text: string): boolean {
  const before = chats.get(key);
  if (!before) return false;
  const with_ = (sender: string | null, words: string) => ({ ...chats.get(key)!, postTime: Date.now(), messages: [...(chats.get(key) ?? before).messages, { sender, text: words, time: Date.now(), mime: null, uri: null }] });
  chats.set(key, with_(null, text));
  setTimeout(() => (chats.delete(key), tellChats()), 900);
  setTimeout(() => (chats.set(key, { ...before, postTime: Date.now(), messages: [...before.messages, { sender: null, text, time: Date.now() - 1000, mime: null, uri: null }, { sender: before.title, text: 'Perfect, see you there', time: Date.now(), mime: null, uri: null }] }), tellChats()), 6000);
  tellChats();
  return true;
}

export const plain = (label: string, title: string, text: string, ago: number, more: Partial<NativeActiveNotification> = {}): NativeActiveNotification => ({
  key: `${label}:${title}`, packageName: pkg(label), title, text, subText: null, postTime: now - ago * MIN, isOngoing: false, category: null,
  progress: null, progressMax: null, progressIndeterminate: false, liveUpdateExtras: {}, ...more,
});
export const waiting = new Map([plain('Amazon', 'Out for delivery', 'Your parcel arrives today by 2 pm', 24)].map((one) => [one.key, one]));

/** Live updates, such as a delivery on its way. */
export const live: NativeLiveNotification[] = [];

// ---------------------------------------------------------------- music

const cover = (sky: string, sun: string, sea: string) =>
  drawn(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="${sky}"/><circle cx="150" cy="150" r="70" fill="${sun}"/><path d="M0 170q38-22 75 0t75 0 75 0 75 0v130H0z" fill="${sea}"/><path d="M0 215q38-18 75 0t75 0 75 0 75 0v85H0z" fill="#0004"/></svg>`);
const SONGS = [
  { title: 'Coconuts', artist: 'The Husks', album: 'Palm Reading', artUri: cover('#8fd3c8', '#7a4a2b', '#e9c98f'), durationMs: 156_000 },
  { title: 'Low Tide', artist: 'The Verandahs', album: 'Slow Summer', artUri: cover('#f2b880', '#fff1c9', '#2f6f7e'), durationMs: 214_000 },
  { title: 'Long Way Home', artist: 'The Verandahs', album: 'Slow Summer', artUri: cover('#7a5c8e', '#ffd9a0', '#34406b'), durationMs: 187_000 },
  { title: 'Paper Lanterns', artist: 'June & Co', album: 'Paper Lanterns', artUri: cover('#1f3d4c', '#ff9a76', '#10232e'), durationMs: 241_000 },
];
const player = { song: 0, at: 61_000, since: now, playing: true };
const position = () => Math.min(SONGS[player.song].durationMs, player.at + (player.playing ? Date.now() - player.since : 0));

export function playing(): NativeMediaSession[] {
  if (position() >= SONGS[player.song].durationMs) Object.assign(player, { song: (player.song + 1) % SONGS.length, at: 0, since: Date.now() });
  return [{
    key: 'music', packageName: pkg('Spotify'), appLabel: 'Spotify', ...SONGS[player.song], positionMs: position(), capturedAt: Date.now(), speed: 1,
    state: player.playing ? 'playing' : 'paused', canPrevious: true, canNext: true, canSeek: true, customActions: [],
  }];
}

export function press(command: string, to: number | null): boolean {
  const at = position();
  const skip = (by: number) => Object.assign(player, { song: (player.song + by + SONGS.length) % SONGS.length, at: 0 });
  if (command === 'next') skip(1);
  else if (command === 'previous') at > 4000 ? (player.at = 0) : skip(-1);
  else player.at = command === 'seek' ? (to ?? 0) : at;
  if (command === 'toggle') player.playing = !player.playing;
  else if (command === 'play' || command === 'pause') player.playing = command === 'play';
  player.since = Date.now();
  changed('onMediaChanged');
  return true;
}

export const badges = (): string[] => [...new Set([...[...chats.values(), ...waiting.values()].map((one) => one.packageName), pkg('Gmail')])];
