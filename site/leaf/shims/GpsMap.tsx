/** A made-up town to drive through. The phone's own (src/root/widgets/gps/GpsMap.tsx) asks OpenStreetMap for the real one. */
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { useIsLightTheme, useColors } from '@/hooks/useColors';

export const GPS_MAP_CREDIT = '';
export interface MapRoute { runs: unknown[]; end: [number, number]; cameras: [number, number][] }

const STREETS = 'M-20 60H420M-20 128H420M-20 206H420M-20 268H420M46-20V340M118-20V340M262-20V340M330-20V340';
const MAIN = 'M190 340V170q0-40 34-60T420 20M-20 170H190';

export function GpsMap({ style }: { style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  const light = useIsLightTheme();
  return (
    <View style={[style, { overflow: 'hidden' }]} pointerEvents="none">
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 380 310" preserveAspectRatio="xMidYMid slice">
        <Rect width={380} height={310} fill={light ? '#e9e9e6' : '#1b1d1e'} />
        <Path d="M262 206h68v62h-68z M46 60h72v68H46z" fill={light ? '#d5e2d0' : '#24302a'} />
        <Path d="M-20 300q90-34 170 0t250-16v60H-20z" fill={light ? '#c9dbe6' : '#1d2b36'} />
        <Path d={STREETS} stroke={light ? '#fff' : '#2b2e30'} strokeWidth={7} fill="none" />
        <Path d={MAIN} stroke={light ? '#fff' : '#3a3e41'} strokeWidth={15} fill="none" />
        <Path d="M190 200V170q0-40 34-60T420 20" stroke={colors.accent} strokeWidth={6} fill="none" />
        <Circle cx={190} cy={206} r={26} fill={colors.accent} opacity={0.2} />
        <Path d="M190 192l12 26-12-6-12 6z" fill={colors.accent} />
      </Svg>
    </View>
  );
}
