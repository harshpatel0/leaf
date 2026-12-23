import type { TextStyle } from 'react-native';

import { useColors } from '@/hooks/useColors';

/** Soft shadow for text drawn straight onto the page, so it reads over any picture. */
export function usePageTextShadow(): TextStyle {
  const colors = useColors();
  return { textShadowColor: colors.onPageShadow, textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } };
}
