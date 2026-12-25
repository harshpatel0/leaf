import { StyleSheet, Text, View } from 'react-native';

import { useLivePolling, useVisibleLive } from '@/data/liveStore';
import { useUiStore } from '@/data/uiStore';
import { PageId } from '@/consts/pages';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { LiveNotificationView } from '@/root/live/LiveNotificationView';
import { currentRides } from '@/transtrack/describe';
import { alreadyShown } from '@/transtrack/ride';
import { useTransTrackOn, useTransTrackStore } from '@/transtrack/store';
import { Surface } from '@/ui/Surface';
import { formatStamp } from '@/utils/formatTime';
import { GAP } from '@/utils/gap';

/** Several things can be live at once - each gets its own card. */
const MAX_LIVE = 5;

/**
 * The Live Notification card: appears on its own at the bottom of Root while
 * something is live - a download, a timer, a ride on its way - and disappears
 * when it's over. Never media: what's playing belongs to the Media widget.
 * Live things are pinned to Tiles automatically (a setting, on by
 * default); with "Show pinned widgets in Root" off they then live only there.
 * Long-press one to stop an app showing here.
 */
export function LiveCard() {
  const live = useVisibleLive();
  const pinned = useUiStore((state) => state.autoPinLive);
  const showPinnedInRoot = useUiStore((state) => state.showPinnedInRoot);
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();

  const inGlance = useUiStore((state) => state.liveInGlance);
  const hiddenHere = (pinned && !showPinnedInRoot) || inGlance;
  // A TransTrack ride has its own card here (RideCards).
  const transTrack = useTransTrackOn();
  const answer = useTransTrackStore((s) => s.answer);
  const rides = transTrack && currentRides(answer, now).length > 0;
  const items = hiddenHere ? [] : live.filter((item) => !alreadyShown(item, { rides, leave: false })).slice(0, MAX_LIVE);
  // Keep what's shown current (progress, text, timers) while it's on screen.
  // (Only while Root is showing - it isn't drawn anywhere else.)
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  useLivePolling(items.length > 0 && onRoot);
  if (items.length === 0) return null;

  return (
    <View>
      {items.map((item) => (
        <View key={item.key} style={styles.wrap}>
          <Surface material="card" radius={22} style={styles.card}>
            <LiveNotificationView item={item} />
          </Surface>
          <Text style={[styles.stamp, { color: colors.onPageFaint, fontFamily: fonts.regular }]}>
            Live{GAP}{formatStamp(item.postTime, now)}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 4,
  },
  card: {
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  stamp: {
    fontSize: 10.5,
    textAlign: 'right',
    paddingRight: 20,
    paddingTop: 5,
    paddingBottom: 6,
  },
});
