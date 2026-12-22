import { createContext, useContext } from 'react';
import type { SharedValue } from 'react-native-reanimated';

import type { PageId } from '@/consts/pages';

export interface PagerNavContextValue {
  /** Continuous scroll position in page units (e.g. 1.4 = 40% between Tiles and Drawer). */
  pageProgress: SharedValue<number>;
  goToPage: (page: PageId) => void;
}

export const PagerNavContext = createContext<PagerNavContextValue | null>(null);

export function usePagerNav(): PagerNavContextValue {
  const ctx = useContext(PagerNavContext);
  if (!ctx) throw new Error('usePagerNav must be used within a Pager');
  return ctx;
}
