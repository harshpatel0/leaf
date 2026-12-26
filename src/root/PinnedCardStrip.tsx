import { ChevronRight, Pause, Play } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { registerPinnedCardRenderer, type PinnedCardRendererProps } from '@/components/pinned/registry';
import { PageId } from '@/consts/pages';
import { useCurrentMedia, useLivePolling, useVisibleLive } from '@/data/liveStore';
import { LIVE_CARD_ID, usePinnedStore } from '@/data/pinnedStore';
import { useRootStore } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { mediaCommand, openNotification, type NativeMediaSession } from '@/native/notifications';
import { usePlaybackPosition } from '@/root/live/MediaPlayer';
import { touchCard } from '@/root/cardActivity';
import { PinnedLine } from '@/root/PinnedLine';
import { cardTitle, WIDGETS } from '@/root/registry';
import { Surface } from '@/ui/Surface';
import { mediaLine } from '@/utils/mediaArtist';
import { haptics } from '@/utils/haptics';

/**
 * A Root card pinned to the top of Tiles, as one slim line: icon, title and
 * the widget's one-line summary. Tap to jump to the card on Root; long-press
 * to unpin (the only way when pinned cards are hidden from Root).
 */
function PinnedCardStrip({ cardId }: PinnedCardRendererProps) {
  if (cardId === LIVE_CARD_ID) return <PinnedLiveStrip />;
  return <PinnedRootCard cardId={cardId} />;
}

export function PinnedRootCard({ cardId }: PinnedCardRendererProps) {
  const card = useRootStore((state) => state.cards.find((c) => c.id === cardId));
  const media = useCurrentMedia();
  // A switched-off card draws nothing and asks nothing (it isn't pinned while off; this is the safety net).
  if (card?.deactivated) return null;
  // A pinned Media widget is the same rich line the Live strip uses for music.
  if (card?.type === 'media' && media) return <PinnedMediaStrip session={media} onCard={() => showCard(card.id)} />;
  // Widgets with their own pinned look (live timer / stopwatch, Android widgets).
  const Pinned = card ? WIDGETS[card.type].Pinned : undefined;
  if (card && Pinned) {
    return <Pinned card={card} update={(patch) => useRootStore.getState().updateCardData(card.id, patch)} />;
  }
  return <PinnedGenericCard cardId={cardId} />;
}

function showCard(id: string) {
  touchCard(id);
  useRootStore.getState().setFocusCard(id);
  useUiStore.getState().setCurrentPage(PageId.Root);
}

function PinnedGenericCard({ cardId }: PinnedCardRendererProps) {
  const card = useRootStore((state) => state.cards.find((c) => c.id === cardId));
  const colors = useColors();
  const fonts = useFontFamily();
  const slim = useUiStore((state) => state.slimPinned);
  // Summaries read the clock (world time, "lands 14:20", "3m left"): redraw each minute.
  useNow();
  if (!card) return null;
  const def = WIDGETS[card.type];

  return (
    <Surface material="card" radius={slim ? 14 : 18} style={[styles.surface, slim && styles.surfaceSlim]}>
    <Pressable
      onPress={() => showCard(card.id)}
      onLongPress={() => {
        haptics.grow();
        usePinnedStore.getState().unpinTarget({ kind: 'card', cardId: card.id });
      }}
      style={[styles.row, slim && styles.rowSlim]}
    >
      <def.Icon size={slim ? 16 : 20} color={colors.text} />
      <Text style={[styles.title, slim && styles.titleSlim, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
        {cardTitle(card)}
      </Text>
      <View style={styles.fill}>
        <Text style={[styles.summary, slim && styles.summarySlim, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={1}>
          {def.summaryBold?.(card) ? (
            <Text style={{ color: colors.text, fontFamily: fonts.bold }}>{def.summaryBold(card)}  </Text>
          ) : null}
          {def.summary(card)}
        </Text>
      </View>
      <ChevronRight size={18} color={colors.textFaint} />
    </Pressable>
    </Surface>
  );
}

/**
 * The Live card pinned to Tiles: one line - the app's name and what it wants
 * to show ("Uber: Your driver is shortly arriving") - with the bottom edge of
 * the pin as its progress bar (a download, a ride). Never media.
 * Several can be live at once; each gets its own line. Draws nothing while
 * nothing is live.
 */
function PinnedLiveStrip() {
  // Media never pins here - pin the Media widget for that.
  const live = useVisibleLive();
  const inGlance = useUiStore((state) => state.liveInGlance);
  const items = inGlance ? [] : live.slice(0, MAX_PINNED_LIVE);
  useLivePolling(items.length > 0);
  if (items.length === 0) return null;

  // One line per live thing - several can run at once (a ride + a download).
  return (
    <View style={styles.liveStack}>
      {items.map((item) => {
        const max = item.progressMax ?? 0;
        const fraction = !item.progressIndeterminate && item.progress !== null && max > 0 ? item.progress / max : null;
        return (
          <LiveLine
            key={item.key}
            app={item.appLabel}
            info={item.title ?? item.text ?? ''}
            fraction={fraction}
            onPress={() => void openNotification(item.key)}
          />
        );
      })}
    </View>
  );
}

function PinnedMediaStrip({ session, onCard }: { session: NativeMediaSession; onCard: () => void }) {
  const colors = useColors();
  const position = usePlaybackPosition(session);
  const playing = session.state === 'playing' || session.state === 'buffering';
  return (
    <LiveLine
      app={session.appLabel}
      info={mediaLine(session.title, session.artist)}
      fraction={session.durationMs ? position / session.durationMs : null}
      // An app on a computer can't be opened from here.
      onPress={session.computer ? onCard : () => void mediaCommand(session.key, 'open')}
      trailing={
        <Pressable
          hitSlop={10}
          onPress={() => {
            haptics.step();
            void mediaCommand(session.key, 'toggle');
          }}
        >
          {playing ? (
            <Pause size={22} color={colors.accent} fill={colors.accent} strokeWidth={0} />
          ) : (
            <Play size={22} color={colors.accent} fill={colors.accent} strokeWidth={0} />
          )}
        </Pressable>
      }
    />
  );
}

function LiveLine({ app, ...rest }: Omit<Parameters<typeof PinnedLine>[0], 'name'> & { app: string }) {
  return <PinnedLine name={app} {...rest} />;
}

// Tiles renders pinned cards through the registry, so it never imports Root.
registerPinnedCardRenderer(PinnedCardStrip);

/** Pinned lines at most, so Tiles isn't taken over. */
const MAX_PINNED_LIVE = 3;

const styles = StyleSheet.create({
  liveStack: {
    gap: 8,
  },
  surface: {
    minHeight: 56,
    marginHorizontal: 4,
    justifyContent: 'center',
  },
  edge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
  },
  edgeFill: {
    height: 3,
  },
  line: {
    fontSize: 15,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 56,
    paddingHorizontal: 18,
  },
  title: {
    fontSize: 16,
  },
  fill: {
    flex: 1,
  },
  summary: {
    fontSize: 13,
  },
  // Settings → Slim pinned cards.
  surfaceSlim: {
    minHeight: 42,
  },
  rowSlim: {
    height: 42,
    paddingHorizontal: 14,
    gap: 10,
  },
  titleSlim: {
    fontSize: 14,
  },
  summarySlim: {
    fontSize: 12,
  },
});
