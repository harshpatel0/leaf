/** The apps on the website's phone. None of them are real: a name, and an icon of ours from assets/app-icons. */
import icons from './icons.json';

/** A picture made of shapes, as an address. */
export const drawn = (svg: string): string => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/** Label, the colour behind it once it's open, and minutes used today. */
const LIST: [string, string, number?][] = [
  ['Bank', '#176f5e', 2], ['Books', '#a34d29', 12], ['Calculator', '#465472'], ['Calendar', '#1b4f6b', 3], ['Camera', '#262c38', 5],
  ['Chat', '#b8472d', 26], ['Clips', '#4531b3', 47], ['Clock', '#1f3164'], ['Eats', '#a82e24'], ['Files', '#8f5a10'],
  ['Friends', '#a93560', 14], ['Games', '#5a33a8', 8], ['Health', '#2f7d5e'], ['Mail', '#5951b5', 6], ['Maps', '#3b7a29', 9],
  ['Music', '#146470', 34], ['News', '#742a3c', 4], ['Phone', '#17685a', 7], ['Photos', '#2c6c96', 3], ['Recorder', '#8a2b75'],
  ['Settings', '#465469'], ['Shop', '#a82759'], ['Sketch', '#2b659c'], ['Trains', '#1d7340', 2], ['Video', '#125c8f', 19], ['Wallet', '#70391f'], ['Watch', '#371549'], ['Web', '#1f56c9', 11],
];

export const pkg = (label: string): string => `made.up.${label.toLowerCase()}`;
const iconOf = (label: string): string => drawn(icons[label.toLowerCase() as keyof typeof icons]);

export const APPS = LIST.map(([label, back]) => ({
  packageName: pkg(label), activityName: '.Main', label, iconUri: iconOf(label), isSystem: true, firstInstallTime: 0, category: null, back,
}));
export const MINUTES: Record<string, number> = Object.fromEntries(LIST.map(([label, , minutes]) => [pkg(label), minutes ?? 0]));
export const appOf = (packageName: string) => APPS.find((app) => app.packageName === packageName);
