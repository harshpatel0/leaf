import { createContext, useContext, type RefObject } from 'react';
import type { View } from 'react-native';

/**
 * Ref to the `BlurTargetView` wrapping Canopy's own background image. On
 * Android, expo-blur can only blur what's inside such a target — never the
 * system wallpaper behind the window — so blurred surfaces read this and fall
 * back to a plain tint while it's null (no Canopy background set).
 */
export const BlurTargetContext = createContext<RefObject<View | null> | null>(null);

export function useBlurTarget(): RefObject<View | null> | null {
  return useContext(BlurTargetContext);
}
