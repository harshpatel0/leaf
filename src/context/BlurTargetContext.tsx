import { createContext, useContext, type RefObject } from 'react';
import type { View } from 'react-native';

/**
 * Ref to the view holding Canopy's own background picture, or null when
 * there's none (see-through, or a theme without a picture). Frosted surfaces
 * need that picture - Android can't blur the system wallpaper behind the
 * window - so they fall back to a plain tint while it's null.
 */
export const BlurTargetContext = createContext<RefObject<View | null> | null>(null);

export function useBlurTarget(): RefObject<View | null> | null {
  return useContext(BlurTargetContext);
}
