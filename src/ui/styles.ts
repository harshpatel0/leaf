import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

import { currentLook } from '@/interface/current';

type AnyStyle = ViewStyle | TextStyle | ImageStyle;
type NamedStyles<T> = { [P in keyof T]: AnyStyle };

const isRadius = (key: string) => key.startsWith('border') && key.endsWith('Radius');

/**
 * `StyleSheet.create`, with every corner radius drawn the way the active interface style draws corners
 * (Metro squares them). Use it for any style with a `borderRadius`; for one worked out inline, use `corner()`.
 */
export function createStyles<T extends NamedStyles<T>>(styles: T & NamedStyles<T>): T {
  const sheet = StyleSheet.create(styles) as Record<string, AnyStyle>;
  const out: Record<string, AnyStyle> = {};
  for (const [name, style] of Object.entries(sheet)) {
    const radii = Object.entries(style).filter(([key, value]) => isRadius(key) && typeof value === 'number') as [string, number][];
    if (radii.length === 0) {
      out[name] = style;
      continue;
    }
    // One copy per look, made the first time it's needed, so the style keeps its identity between renders.
    const byLook = new Map<string, AnyStyle>();
    Object.defineProperty(out, name, {
      enumerable: true,
      get: () => {
        const look = currentLook();
        let drawn = byLook.get(look.id);
        if (!drawn) {
          drawn = { ...style, ...Object.fromEntries(radii.map(([key, value]) => [key, look.corner(value)])) };
          byLook.set(look.id, drawn);
        }
        return drawn;
      },
    });
  }
  return out as T;
}
