import { createContext, useContext } from 'react';

import { useColors } from '@/hooks/useColors';
import { OnCardContext } from '@/ui/Surface';

/** Set in a window with a plain background, where nothing is over your wallpaper. */
export const PlainContext = createContext(false);

/** For words and icons that may be straight on the page: white over your wallpaper there, and as on any surface without one or on a card. */
export function useOnPage(): { plain: boolean; strong: string; muted: string } {
  const colors = useColors();
  const window = useContext(PlainContext);
  const plain = useContext(OnCardContext) || window;
  return plain ? { plain, strong: colors.text, muted: colors.textMuted } : { plain, strong: colors.onPage, muted: colors.onPageMuted };
}
