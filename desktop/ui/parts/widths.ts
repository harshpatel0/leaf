import { useWindowDimensions } from 'react-native';

/** Below this the title bar has fewer buttons, and what they did is in a menu. */
export const TIGHT = 600;
/** Below this the first page is one column. */
export const NARROW = 780;
/** Below this the pages in the title bar are only their icons. */
export const NAMED = 960;
/** From this it's three: notifications, cards, photos and files. */
export const WIDE = 1120;

/** How far apart things on the first page are. A small window, such as the tray's, has less to give. */
const ROOMY = { side: 12, between: 24, cards: 14, inside: 22, rows: 16 };
const SMALL: typeof ROOMY = { side: 8, between: 14, cards: 6, inside: 18, rows: 12 };

export const useSpacing = (): typeof ROOMY => (useWindowDimensions().width < NARROW ? SMALL : ROOMY);
