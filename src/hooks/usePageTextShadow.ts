import type { TextStyle } from 'react-native';

import { useColors } from '@/hooks/useColors';

/** No shadow at all, rather than a transparent one: Android takes that as unset and draws its own grey. */
const NONE: TextStyle = {};

/** Soft shadow for text drawn straight onto the page, so it reads over any picture. */
export function usePageTextShadow(): TextStyle {
  const colors = useColors();
  if (colors.onPageShadow === 'transparent') return NONE;
  return { textShadowColor: colors.onPageShadow, textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } };
}
