import type { TextStyle } from 'react-native';

import { FONT_WEIGHTS, type FontFamilyId, type FontWeights } from '@/consts/fonts';
import { useUiStore } from '@/data/uiStore';
import { lookFor } from '@/interface/current';
import type { InterfaceId } from '@/interface/types';

interface Type {
  weights: FontWeights;
  heading: TextStyle;
}

const cache = new Map<string, Type>();

function typeFor(interfaceId: InterfaceId, fontFamily: FontFamilyId): Type {
  const key = `${interfaceId}|${fontFamily}`;
  let type = cache.get(key);
  if (!type) {
    const look = lookFor(interfaceId);
    const family = FONT_WEIGHTS[fontFamily];
    type = { weights: look.weights(family), heading: look.heading(family) };
    cache.set(key, type);
  }
  return type;
}

/** The active font family's weight → PostScript-name mapping, for use in `fontFamily` styles. */
export function useFontFamily(): FontWeights {
  return useUiStore((state) => typeFor(state.interfaceId, state.fontFamily)).weights;
}

/** What the interface style adds to page, card and sheet titles. Goes last in the style list. */
export function useHeadingStyle(): TextStyle {
  return useUiStore((state) => typeFor(state.interfaceId, state.fontFamily)).heading;
}
