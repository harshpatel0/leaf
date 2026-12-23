import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { inkFor } from '@/consts/colors';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow, useNowEvery } from '@/hooks/useNow';
import { openTransTrack } from '@/native/transtrack';
import { act } from '@/transtrack/act';
import { rideLink } from '@/transtrack/describe';
import type { FeedAction, Ride } from '@/transtrack/feed';
import { rideLines, ridePhase, rideProgress, rideTitle } from '@/transtrack/ride';
import { RideBullet } from '@/transtrack/RideBullet';
import { RideStops } from '@/transtrack/RideStops';
import { useCanAct } from '@/transtrack/store';
import { useSmoothFraction } from '@/ui/ProgressFill';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** How often the marker moves on and the minutes are redrawn. */
const TICK_MS = 5_000;
/** The coloured edge along the top of a ride's card. */
export const STRIPE = 4;

/** Stops closer together than this on the strip are left off it. */
const MIN_POINT_GAP = 9;

/**
 * A ride in progress, drawn as TransTrack draws its own: the line's bullet, what to do next in large type, and a strip with a
 * marker for where you are. TransTrack's map is a straight line of stops here (RideStops). Goes in a card with a stripe on top.
 */
export function RideSign({ ride, open, onFollow }: { ride: Ride; /** The stops are showing. */ open: boolean; onFollow: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const minute = useNow();
  const now = Math.max(useNowEvery(useAppActive(), TICK_MS), minute);
  const [busy, setBusy] = useState(false);
  const phase = ridePhase(ride, now);
  const run = (action: FeedAction) => {
    setBusy(true);
    void act(action, ride.id).finally(() => setBusy(false));
  };
  const follow = () => {
    haptics.step();
    onFollow();
  };
  const canBoard = useCanAct('boarded');
  const canEnd = useCanAct('end');
  const canFollow = phase === 'onboard' && ride.stops.length > 0;

  return (
    <View style={styles.sign}>
      <Pressable style={styles.head} onPress={() => openTransTrack(rideLink(ride.id))} accessibilityHint="Opens it in TransTrack">
        <RideBullet bullet={ride.bullet} size={34} />
        <View style={styles.fill}>
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }]} numberOfLines={2}>
            {rideTitle(ride, now)}
          </Text>
          <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.medium }]}>{rideLines(ride, now).join('\n')}</Text>
        </View>
      </Pressable>

      {canFollow && open ? (
        <RideStops ride={ride} now={now} />
      ) : (
        <Pressable disabled={!canFollow} onPress={follow}>
          <RideStrip ride={ride} progress={phase === 'waiting' ? 0 : rideProgress(ride, now)} arrived={phase === 'arrived'} />
        </Pressable>
      )}
      {canFollow ? (
        <Pressable hitSlop={8} onPress={follow} accessibilityRole="button">
          <Text style={[styles.follow, { color: colors.accentText, fontFamily: fonts.bold }]}>{open ? 'Hide the stops' : `Follow your ${ride.kind}`}</Text>
        </Pressable>
      ) : null}

      <View style={[styles.actions, busy && styles.busy]}>
        {phase === 'waiting' && canBoard ? (
          <Pressable disabled={busy} onPress={() => run('boarded')} style={[styles.button, { backgroundColor: ride.color }]} accessibilityRole="button">
            <Text style={[styles.buttonText, { color: inkFor(ride.color), fontFamily: fonts.bold }]}>I’m on</Text>
          </Pressable>
        ) : null}
        <PressableSurface
          material="inset"
          radius={12}
          disabled={busy}
          onPress={() => (canEnd ? run('end') : openTransTrack(rideLink(ride.id)))}
          style={styles.button}
          accessibilityRole="button"
        >
          <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.bold }]}>
            {!canEnd ? 'Open in TransTrack' : phase === 'arrived' ? 'Done' : 'End ride'}
          </Text>
        </PressableSurface>
      </View>
    </View>
  );
}

/** Where you got on, the line with a point for each stop, a marker for where you are, and where you get off. */
function RideStrip({ ride, progress, arrived }: { ride: Ride; progress: number; arrived: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [width, setWidth] = useState(0);
  const along = useSmoothFraction(progress, 800);
  const done = useAnimatedStyle(() => ({ width: `${along.value * 100}%` }));
  const here = useAnimatedStyle(() => ({ left: `${along.value * 100}%` }));
  const total = ride.arriveAt - ride.boardAt;
  const between = total > 0 ? ride.stops.slice(0, -1) : [];
  const points = width / (between.length + 1) >= MIN_POINT_GAP ? between : [];
  const muted = { color: colors.textMuted, fontFamily: fonts.medium };
  return (
    <View>
      <View style={styles.strip}>
        <View style={[styles.stop, { borderColor: ride.color }]} />
        <View style={[styles.line, { backgroundColor: colors.borderStrong }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          <Animated.View style={[styles.done, { backgroundColor: ride.color }, done]} />
          {points.map((s, i) => (
            <View key={`${s.name}${i}`} style={[styles.point, { left: `${((s.at - ride.boardAt) / total) * 100}%`, backgroundColor: colors.text }]} />
          ))}
          {/* Inside the line, so it runs from one end's dot to the other's. */}
          {arrived ? null : <Animated.View style={[styles.here, { backgroundColor: colors.text, borderColor: ride.color }, here]} />}
        </View>
        <View style={[styles.stop, { borderColor: ride.color }, arrived && { backgroundColor: ride.color }]} />
      </View>
      <View style={styles.ends}>
        <View style={styles.fill}>
          <Text style={[styles.endName, muted]} numberOfLines={1}>
            {ride.from}
          </Text>
          {ride.fromStand ? <Text style={[styles.endStand, muted]}>{ride.fromStand}</Text> : null}
        </View>
        <View style={styles.fill}>
          <Text style={[styles.endName, styles.right, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
            {ride.place}
          </Text>
          {ride.placeStand ? <Text style={[styles.endStand, styles.right, muted]}>{ride.placeStand}</Text> : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sign: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fill: { flex: 1 },
  title: { fontSize: 19, lineHeight: 26 },
  sub: { fontSize: 13, lineHeight: 20 },
  strip: { flexDirection: 'row', alignItems: 'center', height: 20, marginHorizontal: 2 },
  stop: { width: 14, height: 14, borderRadius: 7, borderWidth: 4 },
  line: { flex: 1, height: 6 },
  done: { height: 6 },
  point: { position: 'absolute', top: 1, width: 4, height: 4, borderRadius: 2, marginLeft: -2, opacity: 0.55 },
  here: { position: 'absolute', top: -5, width: 16, height: 16, borderRadius: 8, borderWidth: 4, marginLeft: -8 },
  ends: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  endName: { fontSize: 12, lineHeight: 18 },
  endStand: { fontSize: 11, lineHeight: 15 },
  right: { textAlign: 'right' },
  follow: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 8 },
  busy: { opacity: 0.5 },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 42, borderRadius: 12 },
  buttonText: { fontSize: 13, lineHeight: 19 },
});
