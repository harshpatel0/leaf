/** The apps on the website's phone. None of them are real: a name, a colour and one of Lucide's icons. */
import { __iconData as alarm } from 'glyph/alarm-clock';
import { __iconData as bag } from 'glyph/shopping-bag';
import { __iconData as book } from 'glyph/book-open';
import { __iconData as calculator } from 'glyph/calculator';
import { __iconData as calendar } from 'glyph/calendar-days';
import { __iconData as camera } from 'glyph/camera';
import { __iconData as chat } from 'glyph/message-circle';
import { __iconData as clapper } from 'glyph/clapperboard';
import { __iconData as folder } from 'glyph/folder';
import { __iconData as gallery } from 'glyph/image';
import { __iconData as game } from 'glyph/gamepad-2';
import { __iconData as globe } from 'glyph/globe';
import { __iconData as bank } from 'glyph/landmark';
import { __iconData as mail } from 'glyph/mail';
import { __iconData as map } from 'glyph/map';
import { __iconData as mic } from 'glyph/mic';
import { __iconData as music } from 'glyph/music';
import { __iconData as news } from 'glyph/newspaper';
import { __iconData as pen } from 'glyph/pencil';
import { __iconData as phone } from 'glyph/phone';
import { __iconData as scroll } from 'glyph/infinity';
import { __iconData as gear } from 'glyph/settings';
import { __iconData as train } from 'glyph/train-front';
import { __iconData as utensils } from 'glyph/utensils';
import { __iconData as users } from 'glyph/users';
import { __iconData as video } from 'glyph/video';
import { __iconData as wallet } from 'glyph/wallet';
import { __iconData as heart } from 'glyph/heart-pulse';

export interface Glyph {
  node: [string, Record<string, string>][];
}

/** A picture made of shapes, as an address. */
export const drawn = (svg: string): string => `data:image/svg+xml,${encodeURIComponent(svg)}`;

function iconOf({ node }: Glyph, back: string, ink: string): string {
  const shapes = node.map(([tag, { key: _, ...rest }]) => `<${tag} ${Object.entries(rest).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return drawn(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 48 48"><circle cx="24" cy="24" r="24" fill="${back}"/><g transform="translate(12 12)" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes}</g></svg>`);
}

/** Label, icon, colour, and minutes used today. */
const LIST: [string, Glyph, string, number?][] = [
  ['Bank', bank, '#1f6f5c', 2], ['Books', book, '#a4643a', 12], ['Calculator', calculator, '#4a4e57'], ['Calendar', calendar, '#3d6fd6', 3], ['Camera', camera, '#33363d', 5],
  ['Chat', chat, '#2f9e5b', 26], ['Clips', scroll, '#d8385e', 47], ['Clock', alarm, '#5b5fc7'], ['Eats', utensils, '#e2703a'], ['Files', folder, '#c79a2b'],
  ['Friends', users, '#4666d9', 14], ['Games', game, '#7a4fd0', 8], ['Health', heart, '#cf4a4a'], ['Mail', mail, '#c9483b', 6], ['Maps', map, '#2c8f7b', 9],
  ['Music', music, '#1d1d22', 34], ['News', news, '#7d3340', 4], ['Phone', phone, '#2f8f4e', 7], ['Photos', gallery, '#d9a02e', 3], ['Recorder', mic, '#b8443f'],
  ['Settings', gear, '#6a6f78'], ['Shop', bag, '#d1568c'], ['Sketch', pen, '#4b8bbf'], ['Trains', train, '#287a46', 2], ['Video', video, '#c03434', 19], ['Wallet', wallet, '#3a3f8f'], ['Watch', clapper, '#5a2a6b'], ['Web', globe, '#2f7bd0', 11],
];

export const pkg = (label: string): string => `made.up.${label.toLowerCase()}`;

export const APPS = LIST.map(([label, glyph, back]) => ({
  packageName: pkg(label), activityName: '.Main', label, iconUri: iconOf(glyph, back, '#fff'), isSystem: true, firstInstallTime: 0, category: null, back,
}));
export const MINUTES: Record<string, number> = Object.fromEntries(LIST.map(([label, , , minutes]) => [pkg(label), minutes ?? 0]));
export const appOf = (packageName: string) => APPS.find((app) => app.packageName === packageName);
export const faceOf = (label: string): string => appOf(pkg(label))!.iconUri;
