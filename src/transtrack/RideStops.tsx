import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import type { Ride } from '@/transtrack/feed';
import { rideAt, rideLine } from '@/transtrack/ride';
import { formatClock } from '@/utils/formatTime';

/** Every row is this tall, so the marker's place is just arithmetic. */
const ROW = 50;
/** From a row's top to the middle of its dot (level with the name). */
const DOT_Y = 17;
const DOT = 12;
const HERE = 18;
const LINE = 5;
const RAIL = 22;
/** Most of the list in view at once; it scrolls along by itself. */
const MAX_HEIGHT = ROW * 6.5;
/** Above the stop you're at, this many stay in view. */
const KEEP_ABOVE = 1;
/** How a line changes from one weight to the next, like lyrics. */
const FADE = { duration: 700, easing: Easing.inOut(Easing.cubic) };
/** How strongly each line shows. */
const SHOW = { passed: 0.4, at: 1, next: 1, later: 0.7 };

type Role = keyof typeof SHOW;

/**
 * The ride as a straight line: a point for every stop, and a marker moving along it. The names read like lyrics, as on
 * TransTrack's ride screen: the stop you're at is bold, the next semibold, passed ones fade, and yours is in the line's colour.
 */
export function RideStops({ ride, now }: { ride: Ride; now: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const list = useRef<ScrollView>(null);
  const line = rideLine(ride);
  const last = line.length - 1;
  const where = rideAt(line, now);
  const at = Math.floor(where);

  const along = useSharedValue(where);
  useEffect(() => {
    along.value = withTiming(where, { duration: 800 });
  }, [along, where]);
  const here = useAnimatedStyle(() => ({ transform: [{ translateY: along.value * ROW }] }));
  const done = useAnimatedStyle(() => ({ height: along.value * ROW }));

  const y = Math.max(0, at - KEEP_ABOVE) * ROW;
  // Where it opens; after that only the glide below moves it (a changing contentOffset jumps).
  const [openAt] = useState(y);
  const opened = useRef(false);
  useEffect(() => {
    list.current?.scrollTo({ y, animated: opened.current });
    opened.current = true;
  }, [y]);

  return (
    <ScrollView ref={list} nestedScrollEnabled showsVerticalScrollIndicator={false} style={styles.list} contentOffset={{ x: 0, y: openAt }}>
      <View style={[styles.line, { height: last * ROW, backgroundColor: colors.borderStrong }]} />
      <Animated.View style={[styles.line, { backgroundColor: ride.color }, done]} />
      {line.map((stop, i) => {
        const off = i === last;
        const role: Role = i < at ? 'passed' : i === at ? 'at' : i === at + 1 ? 'next' : 'later';
        const reached = i <= at;
        const time = i === 0 ? `Got on ${formatClock(stop.at)}` : `${off ? 'Get off ' : ''}~${formatClock(stop.at)}`;
        return (
          <View key={`${stop.name}${i}`} style={styles.row}>
            <View style={[styles.dot, { borderColor: reached || off ? ride.color : colors.textFaint, backgroundColor: reached ? ride.color : colors.backgroundSolid }]} />
            <Lyric text={stop.name} role={role} off={off} color={off ? ride.color : colors.text}>
              <Text style={[styles.time, { color: colors.textMuted, fontFamily: off || role === 'at' ? fonts.semibold : fonts.regular }]}>{time}</Text>
            </Lyric>
          </View>
        );
      })}
      <Animated.View style={[styles.here, { backgroundColor: colors.text, borderColor: ride.color }, here]} />
    </ScrollView>
  );
}

/** A stop's name in three weights on top of each other, cross-faded as its role changes (fonts can't blend weights). */
function Lyric({ text, role, off, color, children }: { text: string; role: Role; off: boolean; color: string; children: React.ReactNode }) {
  const fonts = useFontFamily();
  const level = off || role === 'at' ? 2 : role === 'next' ? 1 : 0;
  const show = off ? 1 : SHOW[role];
  const opacity = useSharedValue(show);
  useEffect(() => {
    opacity.value = withTiming(show, FADE);
  }, [opacity, show]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View style={[styles.lyric, style]}>
      <View>
        <Weight text={text} color={color} font={fonts.bold} on={level === 2} />
        <Weight text={text} color={color} font={fonts.semibold} on={level === 1} over />
        <Weight text={text} color={color} font={fonts.regular} on={level === 0} over />
      </View>
      {children}
    </Animated.View>
  );
}

function Weight({ text, color, font, on, over }: { text: string; color: string; font: string; on: boolean; over?: boolean }) {
  const opacity = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    opacity.value = withTiming(on ? 1 : 0, FADE);
  }, [on, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.Text
      numberOfLines={1}
      accessibilityElementsHidden={over}
      importantForAccessibility={over ? 'no' : 'auto'}
      style={[styles.name, over && styles.over, { color, fontFamily: font }, style]}
    >
      {text}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  list: { maxHeight: MAX_HEIGHT },
  line: { position: 'absolute', left: (RAIL - LINE) / 2, top: DOT_Y, width: LINE, borderRadius: LINE / 2 },
  row: { height: ROW, flexDirection: 'row', gap: 12 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 3, marginTop: DOT_Y - DOT / 2, marginHorizontal: (RAIL - DOT) / 2 },
  here: { position: 'absolute', left: (RAIL - HERE) / 2, top: DOT_Y - HERE / 2, width: HERE, height: HERE, borderRadius: HERE / 2, borderWidth: 4 },
  lyric: { flex: 1, paddingTop: 4 },
  name: { fontSize: 18, lineHeight: 26 },
  over: { position: 'absolute', left: 0, right: 0, top: 0 },
  time: { fontSize: 12, lineHeight: 16 },
});
