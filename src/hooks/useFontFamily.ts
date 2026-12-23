import { FONT_WEIGHTS, type FontWeights } from '@/consts/fonts';
import { useUiStore } from '@/data/uiStore';

/** The active font family's weight → PostScript-name mapping, for use in `fontFamily` styles. */
export function useFontFamily(): FontWeights {
  const fontFamily = useUiStore((state) => state.fontFamily);
  return FONT_WEIGHTS[fontFamily];
}
