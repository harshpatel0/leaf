import { makeMutable } from 'react-native-reanimated';

import { DEFAULT_PAGE } from '@/consts/pages';

/**
 * Where the home screen is, for things drawn outside the pager (a backdrop that drifts as you swipe).
 * Read on the UI thread; never re-renders anything.
 */

/** The pager's position in page units (1.4 = 40% of the way from Tiles to the Drawer). Written by Pager. */
export const homePage = makeMutable<number>(DEFAULT_PAGE);

/** How far the Tiles page is scrolled, in px. Written by an interface style's home, if it wants it. */
export const homeScroll = makeMutable(0);
