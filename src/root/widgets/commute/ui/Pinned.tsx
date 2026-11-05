import { BusFront, TrainFront } from 'lucide-react-native';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PageId } from '@/consts/pages';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useLocationStore } from '@/location/locationStore';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow, useNowEvery } from '@/hooks/useNow';
import { BoxedTime } from '@/root/widgets/commute/BoxedTime';
import { usePollingStore } from '@/root/widgets/commute/pollingStore';
import { closestStopId } from '@/root/widgets/commute/nearest';
import { distanceToStop } from '@/root/widgets/commute/proximity';
import { groupOf, isTracking, orderedStops, busRealtimeOn, stopTitle, upcomingFor, useCommuteStore, type CommuteData } from '@/root/widgets/commute/store';
import { whereText } from '@/root/widgets/commute/describe';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { TEXT_TICK_MS, useCommuteRefresh } from '@/root/widgets/commute/ui/shared';
import { LiveButton } from '@/root/widgets/commute/ui/StopBlock';
import { styles } from '@/root/widgets/commute/ui/styles';

/**
 * Pinned to Tiles: one stop's next departure, as a slim strip. Tap it to move along to your next stop
 * (a long press opens the card instead; with one stop, a tap opens it).
 */
export function CommutePinned({ card, update }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const data = card.data as CommuteData;
  const colors = useColors();
  const fonts = useFontFamily();
  const appActive = useAppActive();
  const minute = useNow();
  const now = Math.max(useNowEvery(appActive, TEXT_TICK_MS), minute);
  const trains = useCommuteStore((s) => s.trains);
  const buses = useCommuteStore((s) => s.buses);
  const busLive = useCommuteStore((s) => s.busLive);
  const railStops = useCommuteStore((s) => s.railStops);
  const state = useMemo(() => ({ trains, buses, busLive, railStops }), [trains, buses, busLive, railStops]);
  const slim = useUiStore((s) => s.slimPinned);
  // Follows you: the stop nearest to you, within walking distance (tap to move along - that holds until you're nearest to a different
  // stop). A stop being tracked live always shows; with no position (or nothing within walking distance), the stop you moved to, else the first.
  const stops = orderedStops(data);
  const fix = useLocationStore((s) => s.fix);
  const radiusM = usePollingStore((s) => s.radiusM);
  const nearestId = useMemo(() => {
    const id = closestStopId(fix, stops, buses);
    const stop = stops.find((s) => s.id === id);
    const metres = stop ? distanceToStop(stop, buses) : null;
    return id && metres != null && metres <= radiusM + Math.min(fix?.accuracy ?? 0, 1000) ? id : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix, buses, radiusM, data.stops, data.groups]);
  const tracked = stops.find((s) => isTracking(data, s.id, now));
  const nearStop = nearestId ? stops.find((s) => s.id === nearestId) : undefined;
  const chosen = data.pinFor === nearestId ? stops.find((s) => s.id === data.pin) : undefined;
  const stop = tracked ?? chosen ?? nearStop ?? stops.find((s) => s.id === data.pin) ?? stops[0] ?? null;
  useCommuteRefresh(stop ? [stop] : [], appActive, busRealtimeOn(data), false);
  if (!stop) return null;
  const position = stops.indexOf(stop);
  const openCard = () => {
    useRootStore.getState().setFocusCard(card.id);
    useUiStore.getState().setCurrentPage(PageId.Root);
  };
  const next = upcomingFor(stop, state, now, 1)[0];
  const Icon = stop.kind === 'train' ? TrainFront : BusFront;
  const where = next && stop.kind === 'train' && !next.train?.cancelled ? whereText(stop, next, now) : null;
  const named = data.name?.trim();
  const group = groupOf(data, stop)?.name;
  const heading = [named, group, stopTitle(stop)].filter(Boolean).join(' · ');
  const detail = next
    ? `${next.route ? `${next.route} ` : ''}to ${next.destination}${next.train?.status ? ` · ${next.train.status}` : ''}`
    : 'Nothing leaving soon';

  return (
    <Surface radius={slim ? 14 : 18} style={[styles.pinned, slim && styles.pinnedSlim]}>
      <Pressable
        style={styles.pinnedMain}
        onPress={() => {
          if (stops.length < 2) return openCard();
          haptics.select();
          update({ pin: stops[(position + 1) % stops.length].id, pinFor: nearestId });
        }}
        onLongPress={openCard}
      >
        <Icon size={slim ? 14 : 16} color={colors.accent} />
        {slim ? (
          // Slim: one line - the stop, then where the train is (or what's next).
          <Text style={[styles.pinnedText, styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
            <Text style={{ color: colors.text, fontFamily: fonts.bold }}>{`${heading}  `}</Text>
            {stops.length > 1 ? <Text style={{ color: colors.textFaint }}>{`${position + 1}/${stops.length}  `}</Text> : null}
            <Text style={where ? { color: colors.accentText } : undefined}>{where ?? detail}</Text>
          </Text>
        ) : (
          <View style={styles.pinnedText}>
            <Text style={[styles.pinnedName, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
              {heading}
              {stops.length > 1 ? <Text style={{ color: colors.textFaint, fontFamily: fonts.medium }}>{`  ${position + 1}/${stops.length}`}</Text> : null}
            </Text>
            <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
              {detail}
            </Text>
            {where ? (
              <Text style={[styles.detail, { color: colors.accentText, fontFamily: fonts.medium }]} numberOfLines={2}>
                {where}
              </Text>
            ) : null}
          </View>
        )}
        {next ? <BoxedTime at={next.time} now={now} approx={next.kind === 'bus' && !next.live} size="small" /> : null}
      </Pressable>
      <LiveButton cardId={card.id} stopId={stop.id} on={isTracking(data, stop.id, now)} />
    </Surface>
  );
}
