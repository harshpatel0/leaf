import type { DeskAlbum, DeskApps, DeskCard, DeskFile, DeskGlance, DeskLook, DeskNotification, DeskPhoneStatus, DeskPhoto } from '@/desk/format';

const now = Date.now();
const day = 86_400_000;
const seconds = (t: number) => Math.floor(t / 1000);
const midnight = new Date().setHours(0, 0, 0, 0);
const days = [0, 1, 2, 3, 4, 5, 6];
const hours = Array.from({ length: 168 }, (_, i) => i);

const card = (type: string, data: Record<string, unknown>, more: Partial<DeskCard> = {}): DeskCard => ({
  id: `sample_${type}`, type, title: type, summary: '', by: 'data', collapsed: false, updatedAt: now - 1_500_000, data, ...more,
});

export const CARDS: DeskCard[] = [
  card('weather', {
    place: { name: 'Perth', admin: 'Western Australia', country: 'Australia', latitude: -31.95, longitude: 115.86, timezone: 'Australia/Perth' },
    forecast: {
      fetchedAt: now, utcOffsetSeconds: 28_800, current: { temp: 31, code: 1, isDay: true },
      hourly: { time: hours.map((h) => seconds(midnight + h * 3_600_000)), temp: hours.map((h) => 24 + 8 * Math.sin(((h - 8) / 12) * Math.PI)), rain: hours.map(() => 5), wind: hours.map(() => 18) },
      daily: { time: days.map((d) => seconds(midnight + d * day)), max: [34, 36, 33, 29, 28, 30, 32], min: [19, 21, 20, 17, 16, 17, 18], code: [1, 0, 2, 61, 3, 1, 0], sunrise: days.map((d) => seconds(midnight + d * day + 18_600_000)), sunset: days.map((d) => seconds(midnight + d * day + 69_600_000)), uvMax: days.map(() => 11), rainMax: [5, 0, 10, 70, 30, 5, 0] },
    },
  }),
  card('media', {}),
  card('notes', { pages: [{ id: 'p1', text: '# Boxing Day\n- Prawns\n- **Ice**\n- [ ] Charge the speaker' }, { id: 'p2', text: 'Gate code is on the fridge' }], page: 0 }, { collapsed: true }),
  card('todo', { lists: [{ id: 'l1', name: '', items: [{ id: 'a', text: 'Book the ferry', done: false, at: now + 7_200_000, alarmId: 'x' }, { id: 'b', text: 'Water the plants', done: false }, { id: 'c', text: 'Wrap presents', done: true }] }], list: 0 }),
  card('timer', { durationMs: 600_000, endsAt: now + 372_000 }),
  card('countdown', { events: [{ id: 'e1', name: 'New Year', date: '2027-01-01' }, { id: 'e2', name: 'Albany trip', date: '2027-01-16' }] }),
  card('calculator', {}),
  card('converter', {}, { collapsed: true }),
  card('worldtime', {}),
  card('gps', {}, { by: 'words', title: 'GPS', summary: 'Hay St, Perth' }),
  // One that this LeafDesk has never heard of.
  card('tides', { station: 'Fremantle' }, { title: 'Tides', summary: 'High at 14:10' }),
];

export const LOOK: DeskLook = { theme: 'dark', accent: '#7CC4A4', accentTone: 'dark', surfaceStyle: 'classic', fontFamily: 'jost', seed: null, blurEnabled: true, compactCards: false, folderOpen: 'full', wallpaper: 'file:///wallpaper.jpg' };

export const STATUS: DeskPhoneStatus = { battery: 82, charging: true, charger: 'cable', minutesToFull: 35, batterySaver: false, network: 'wifi', ringer: 'vibrate', doNotDisturb: false, freeGb: 41.3 };

export const NOTIFICATIONS: DeskNotification[] = [
  { key: 'chat', app: 'Messages', package: 'com.google.android.apps.messaging', title: 'Sam', text: 'Bring the esky?', time: now - 240_000, canReply: true, actions: [{ index: 1, title: 'Mark as read' }, { index: 2, title: 'Mute' }, { index: 4, title: 'Mark as read' }], messages: [{ sender: 'Sam', text: 'Still on for tomorrow?', time: now - 300_000 }, { sender: null, text: 'Yep, 11ish', time: now - 280_000 }, { sender: 'Sam', text: 'Bring the esky?', time: now - 240_000 }] },
  { key: 'mail', app: 'Email', package: null, title: 'Your ferry booking', text: 'Rottnest Island, 27 December', time: now - 3_600_000, canReply: false, actions: [] },
];

export const GLANCE: DeskGlance[] = [
  { id: 'sms:1', source: 'codes', title: '482 913', code: '482 913', text: 'MyBank', card: null },
  { id: 'wx:uv', source: 'weather', title: 'UV 11 today in Perth', text: 'Sunscreen and a hat', card: 'sample_weather' },
  { id: 'new', source: 'something-newer', title: 'From a newer Leaf', card: null },
];

export const PHOTOS: DeskPhoto[] = Array.from({ length: 30 }, (_, i) => ({
  id: `p${i}`, time: now - i * 7_400_000, video: i % 7 === 3, name: i % 7 === 3 ? `VID_${1200 - i}.mp4` : `IMG_${1200 - i}.jpg`, size: 3_100_000 + i * 40_000,
}));

export const ALBUMS: DeskAlbum[] = [
  { id: 'camera', name: 'Camera', count: 24, cover: 'p0' },
  { id: 'shots', name: 'Screenshots', count: 6, cover: 'p4' },
];
/** Which photos an album has. */
export const inAlbum = (album: string, i: number): boolean => (i % 5 === 4) === (album === 'shots');

/** Real photos to show in place of the made-up ones (`p0`... and `wallpaper`): JPEGs in base64, put there before the page loads. */
export const realPhotos = (globalThis as { samplePhotos?: Record<string, string> }).samplePhotos ?? {};

/** A made-up photo: hills under a sky. A JPEG in base64, as the phone sends. */
export function picture(id: string, size: number): string {
  if (realPhotos[id]) return realPhotos[id];
  const canvas = document.createElement('canvas');
  const n = Number(id.slice(1));
  canvas.width = size;
  canvas.height = size * (n % 2 ? 0.75 : 1);
  const draw = canvas.getContext('2d');
  if (!draw) return '';
  for (let band = 0; band < 5; band++) {
    draw.fillStyle = `hsl(${(n * 37 + band * 14) % 360} 45% ${78 - band * 13}%)`;
    draw.beginPath();
    draw.moveTo(0, canvas.height);
    for (let x = 0; x <= size; x += size / 40) draw.lineTo(x, canvas.height * (band * 0.2 + 0.05 * Math.sin((x / size) * 6 + n + band * 2)));
    draw.lineTo(size, canvas.height);
    draw.fill();
  }
  return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
}

const folder = (name: string): DeskFile => ({ name, folder: true, size: 0, time: now });
const file = (name: string, size: number): DeskFile => ({ name, folder: false, size, time: now - size * 40 });

/** By path. */
export const FOLDERS: Record<string, DeskFile[]> = {
  '': ['Pictures', 'Download', 'DCIM', 'Documents', 'Music'].map(folder),
  Download: [file('Rottnest map.png', 900_000), file('Quokka.mp4', 21_000_000), file('Ferry tickets.pdf', 184_000), file('track 10.mp3', 8_100_000), file('track 9.mp3', 7_400_000), folder('Receipts')],
  'Download/Receipts': [],
};

const APP_NAMES = ['Bom Weather', 'Calculator', 'Calendar', 'Camera', 'Chrome', 'Clock', 'Contacts', 'Files', 'Gmail', 'Keep Notes', 'Maps', 'Messages', 'Phone', 'Photos', 'Play Store', 'Signal', 'Spotify', 'TransTrack', 'Wallet with quite a long name', 'YouTube'];
const packageOf = (name: string) => `com.sample.${name.toLowerCase().replace(/[^a-z]/g, '')}`;

export const APPS: DeskApps = {
  apps: [...APP_NAMES.map((name) => ({ app: packageOf(name), name })), { app: 'web:com.sample.chrome/1', name: 'Zed (web app)', web: true }],
  tucked: [{ app: 'sc:com.sample.wallet/card', name: 'Library card', web: true }, { app: 'com.sample.hidden', name: 'Hidden app' }],
  pinned: ['Phone', 'Messages', 'Camera'].map(packageOf).map((app): DeskApps['pinned'][number] => app).concat({ folder: 'f1', name: 'Travel', apps: ['Maps', 'TransTrack', 'Bom Weather'].map(packageOf) }, { folder: 'f2', name: 'Tucked away', apps: ['sc:com.sample.wallet/card', 'com.sample.hidden'] }),
  drawers: [
    { id: 'd1', name: 'Social', icon: 'social', apps: ['Signal', 'Gmail'].map(packageOf) },
    { id: 'd2', name: 'From a newer Leaf', icon: 'something', apps: ['Spotify', 'YouTube'].map(packageOf) },
  ],
};
