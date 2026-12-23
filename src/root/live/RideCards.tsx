import { StyleSheet, View } from 'react-native';

import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';
import { useAppActive } from '@/hooks/useAppActive';
import { useNow } from '@/hooks/useNow';
import { currentRides } from '@/transtrack/describe';
import { RideSign, STRIPE } from '@/transtrack/RideSign';
import { toggleRideStops, useRideView } from '@/transtrack/rideView';
import { useTransTrackOn, useTransTrackStore, useTransTrackWatch } from '@/transtrack/store';
import { Surface } from '@/ui/Surface';

/**
 * The ride you're on in TransTrack ("I'm on"), as a card of its own at the bottom of Root for as long as it lasts.
 * Needs the TransTrack card on Root. TransTrack's own notification for it is left off the Live cards (LiveCard).
 */
export function RideCards() {
  const on = useTransTrackOn();
  const onRoot = useUiStore((s) => s.settledPage === PageId.Root);
  useTransTrackWatch(useAppActive() && onRoot && on);
  const answer = useTransTrackStore((s) => s.answer);
  const open = useRideView((s) => s.open);
  const now = useNow();
  if (!on) return null;
  return currentRides(answer, now).map((ride) => (
    <Surface key={ride.id} material="card" radius={22} style={styles.card}>
      <View style={[styles.stripe, { backgroundColor: ride.color }]} />
      <RideSign ride={ride} open={open === ride.id} onFollow={() => toggleRideStops(ride.id)} />
    </Surface>
  ));
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 18, paddingTop: 16 + STRIPE, paddingBottom: 16, marginBottom: 12, overflow: 'hidden' },
  stripe: { position: 'absolute', left: 0, right: 0, top: 0, height: STRIPE },
});
