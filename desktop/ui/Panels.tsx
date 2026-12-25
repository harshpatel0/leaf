import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions } from 'react-native';

import type { Place, WindowFeature } from './link/feature';
import { isShut, useGuard } from './link/guard';
import { connected, fast, useLink } from './link/link';
import { Guarded } from './parts/Guarded';
import { Locked } from './parts/Locked';
import { Glide } from './parts/Moving';
import { Plate } from './parts/Plate';
import { NARROW, useSpacing } from './parts/widths';

/** What the features given have for the first page, at the places asked for: only what this phone allows, and can be had right now. */
export function usePanels(features: WindowFeature[]): (...places: Place[]) => ReactNode[] {
  const may = useLink((link) => link.may);
  const here = useLink(connected);
  const quick = useLink(fast);
  const guard = useGuard();
  const narrow = useWindowDimensions().width < NARROW;
  return (...places) =>
    features.flatMap(({ name, home, page }) => {
      if (!home || !places.includes(home.place)) return [];
      // Cards can be seen while the phone's away, and so can pins.
      if ((home.place !== 'middle' && home.place !== 'top' && !here) || (home.roomy && narrow) || (home.wifi && !quick) || (home.permission && !may.includes(home.permission))) return [];
      return home.lock && isShut(home.lock, guard) ? <Plate key={name} style={styles.locked}><Locked area={home.lock} title={page?.label ?? name} /></Plate> : <Guarded key={name}><home.Panel /></Guarded>;
    });
}

export function Column({ style, children }: { style: object; children: ReactNode }) {
  const { side, between } = useSpacing();
  return <ScrollView style={style} showsVerticalScrollIndicator={false}><Glide style={[styles.column, { paddingHorizontal: side, gap: between }]}>{children}</Glide></ScrollView>;
}

const styles = StyleSheet.create({
  locked: { padding: 20, gap: 12 },
  column: { paddingTop: 6, paddingBottom: 28 },
});
