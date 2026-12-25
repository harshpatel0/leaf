import { BusFront, TrainFront } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageId } from '@/consts/pages';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow, useNowEvery } from '@/hooks/useNow';
import { BoxedTime } from '@/ui/BoxedTime';
import { TEXT_TICK_MS, type TransTrackData } from '@/root/widgets/transtrack/data';
import { journeyFor, nearestStop, nextFrom, statusOf, whereTo } from '@/transtrack/describe';
import { useTransTrackStore, useTransTrackWatch } from '@/transtrack/store';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

/**
 * Pinned to Tiles: the next departure from the journey's stop nearest to you. Tap to move along to the next stop, which holds
 * until you're nearest to a different one; a long press (or a tap, with one stop) opens the card.
 */
export function TransTrackPinned({ card, update }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const data = card.data as TransTrackData;
  const colors = useColors();
  const fonts = useFontFamily();
  const active = useAppActive();
  const onTiles = useUiStore((s) => s.settledPage === PageId.Tiles);
  const slim = useUiStore((s) => s.slimPinned);
  const minute = useNow();
  const now = Math.max(useNowEvery(active, TEXT_TICK_MS), minute);
  const answer = useTransTrackStore((s) => s.answer);
  useTransTrackWatch(active && onTiles);

  const journey = journeyFor(answer, data.journey);
  const stops = journey?.stops ?? [];
  const nearest = nearestStop(stops);
  const stop = (data.pinFor === nearest?.id ? stops.find((s) => s.id === data.pin) : undefined) ?? nearest;
  if (!journey || !stop) return null;

  const openCard = () => {
    useRootStore.getState().setFocusCard(card.id);
    useUiStore.getState().setCurrentPage(PageId.Root);
  };
  const Icon = stop.kind === 'train' ? TrainFront : BusFront;
  const next = nextFrom(stop, now);
  const status = next ? statusOf(next)?.text : null;
  const detail = next ? [whereTo(next, stop.kind), status].filter(Boolean).join(GAP) : 'Nothing leaving soon';
  const position = stops.indexOf(stop);
  const count = stops.length > 1 ? `  ${position + 1}/${stops.length}` : '';

  return (
    <Surface radius={slim ? 14 : 18} style={[styles.strip, slim && styles.stripSlim]}>
      <Pressable
        style={styles.main}
        onPress={() => {
          if (stops.length < 2) return openCard();
          haptics.step();
          update({ pin: stops[(position + 1) % stops.length].id, pinFor: nearest?.id });
        }}
        onLongPress={openCard}
      >
        <Icon size={slim ? 14 : 16} color={colors.accent} />
        <View style={styles.text}>
          <Text style={[slim ? styles.detail : styles.name, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
            {stop.name}
            <Text style={{ color: colors.textFaint, fontFamily: fonts.medium }}>{count}</Text>
            {slim ? <Text style={{ color: colors.textMuted, fontFamily: fonts.medium }}>{`  ${detail}`}</Text> : null}
          </Text>
          {slim ? null : (
            <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
              {detail}
            </Text>
          )}
        </View>
        {next ? <BoxedTime at={next.at} now={now} approx={!next.live} size="small" /> : null}
      </Pressable>
    </Surface>
  );
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: 14, paddingVertical: 10 },
  stripSlim: { paddingHorizontal: 12, paddingVertical: 6 },
  main: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  text: { flex: 1, gap: 1 },
  name: { fontSize: 14 },
  detail: { fontSize: 12 },
});
