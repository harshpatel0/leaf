import type { ReactNode } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { Plate } from './Plate';

/** What's behind words and buttons in the title bar, so they can be read over any wallpaper. */
export function Pill({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return <Plate radius={17} style={[styles.pill, style]}>{children}</Plate>;
}

const styles = StyleSheet.create({ pill: { height: 34, flexDirection: 'row', alignItems: 'center', flexShrink: 1, minWidth: 0 } });
