import { createContext, useContext } from 'react';

import { useColors } from '@/hooks/useColors';

/** Set in a window with a plain background, where nothing is over your wallpaper. */
export const PlainContext = createContext(false);

/** For words and icons straight on the page: white over your wallpaper, and as on any surface without one. */
export function useOnPage(): { plain: boolean; strong: string; muted: string } {
  const colors = useColors();
  const plain = useContext(PlainContext);
  return plain ? { plain, strong: colors.text, muted: colors.textMuted } : { plain, strong: colors.onPage, muted: colors.onPageMuted };
}
