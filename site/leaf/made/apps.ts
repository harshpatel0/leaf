/** The apps on the website's phone, which only look the part: a name, and one of Phosphor's icons from assets/app-icons. */
import icons from './icons.json';

/** A picture made of shapes, as an address. */
export const drawn = (svg: string): string => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/** Label, the colour behind it once it's open, and minutes used today. */
const LIST: [string, string, number?][] = [
  ['Amazon', '#7a4a1a'], ['Bank', '#176f5e', 2], ['Calculator', '#465472'], ['Calendar', '#1b4f6b', 3], ['Camera', '#262c38', 5],
  ['Chrome', '#1f56c9', 11], ['Clock', '#1f3164'], ['Figma', '#5a33a8'], ['Files', '#8f5a10'], ['Gmail', '#a82e24', 6],
  ['Goodreads', '#6b4a2e', 12], ['Instagram', '#a92f6b', 47], ['Maps', '#3b7a29', 9], ['Messages', '#2c5f9e', 4], ['Netflix', '#8c1a22'],
  ['News', '#742a3c', 4], ['Phone', '#17685a', 7], ['Photos', '#2c6c96', 3], ['Recorder', '#8a2b75'], ['Reddit', '#b0441c', 14],
  ['Settings', '#465469'], ['Spotify', '#1a7340', 34], ['Steam', '#1b3550', 8], ['Strava', '#b8472d'], ['TransTrack', '#146470', 2],
  ['Uber Eats', '#2d6b3a'], ['Wallet', '#70391f'], ['WhatsApp', '#176f4a', 26], ['YouTube', '#a02525', 19],
];

const slug = (label: string): string => label.toLowerCase().replace(' ', '');
export const pkg = (label: string): string => `made.up.${slug(label)}`;
/** White lines, or dark ones to be seen on a light theme. */
const iconOf = (label: string, ink = '#fff'): string => drawn(icons[slug(label) as keyof typeof icons].replace('#fff', ink));

export const APPS = LIST.map(([label, back]) => ({
  packageName: pkg(label), activityName: '.Main', label, iconUri: iconOf(label), isSystem: true, firstInstallTime: 0, category: null, back,
}));
const DARK_LINES = APPS.map((app) => ({ ...app, iconUri: iconOf(app.label, '#16191d') }));
let onLight = false;
export const appsNow = () => (onLight ? DARK_LINES : APPS);
/** For a light theme, or not. Whether that's a change. */
export const drawFor = (light: boolean): boolean => light !== onLight && ((onLight = light), true);
export const MINUTES: Record<string, number> = Object.fromEntries(LIST.map(([label, , minutes]) => [pkg(label), minutes ?? 0]));
export const appOf = (packageName: string) => APPS.find((app) => app.packageName === packageName);
