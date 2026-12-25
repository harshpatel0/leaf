import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useRootStore, type WidgetType } from '@/data/rootStore';
import { clearExternal, ExternalDataRow, useExternalSources } from '@/components/settings/ExternalData';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { clearCardData } from '@/root/cardData';
import { refreshSongCacheStats, useSongCacheStats } from '@/root/live/songInfo';
import { WIDGET_ORDER, WIDGETS } from '@/root/registry';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

/** Roughly how much a card's saved data takes, for the list ("12 KB"). */
function sizeOf(data: unknown): number {
  try {
    return JSON.stringify(data).length;
  } catch {
    return 0;
  }
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

interface Entry {
  type: WidgetType;
  /** Cards of this widget on Root that hold something. */
  onRoot: number;
  /** Data kept from a deleted card of this widget. */
  kept: boolean;
  keptCount: number;
  bytes: number;
}

/** Every widget with something saved: what its cards on Root hold, and what deleted cards left behind. */
export function useCardDataEntries(): Entry[] {
  const cards = useRootStore((state) => state.cards);
  const archived = useRootStore((state) => state.archived);
  const songBytes = useSongCacheStats((state) => state.bytes);
  useEffect(() => {
    refreshSongCacheStats();
  }, []);
  const entries: Entry[] = [];
  for (const type of WIDGET_ORDER) {
    if (type === 'remote' || type === 'app') continue;
    const holding = cards.filter((card) => card.type === type && Object.keys(card.data).length > 0);
    const keptSets = archived[type] ?? [];
    const keptData = keptSets.length > 0 ? keptSets : null;
    // What lives on disk beside the cards: the Media card's kept lyrics and Genius summaries.
    const onDisk = type === 'media' ? songBytes : 0;
    if (holding.length === 0 && !keptData && onDisk === 0) continue;
    const bytes = holding.reduce((sum, card) => sum + sizeOf(card.data), 0) + (keptData ? sizeOf(keptData.map((s) => s.data)) : 0) + onDisk;
    entries.push({ type, onRoot: holding.length, kept: !!keptData, keptCount: keptSets.length, bytes });
  }
  return entries;
}

/**
 * How many widgets have something saved - the count on the Settings row. The same rule as
 * `useCardDataEntries`, without sizing (JSON.stringify of every card's data) on each Settings render.
 */
export function useCardDataCount(): number {
  const cards = useRootStore((state) => state.cards);
  const archived = useRootStore((state) => state.archived);
  const songBytes = useSongCacheStats((state) => state.bytes);
  useEffect(() => {
    refreshSongCacheStats();
  }, []);
  const external = useExternalSources().length;
  let count = 0;
  for (const type of WIDGET_ORDER) {
    if (type === 'remote' || type === 'app') continue;
    const onDisk = type === 'media' ? songBytes : 0;
    if (onDisk > 0 || (archived[type]?.length ?? 0) > 0 || cards.some((card) => card.type === type && Object.keys(card.data).length > 0)) count += 1;
  }
  return count + external;
}

/**
 * Settings → Card data: every card that holds saved data - notes, lists, what you've watched, cached
 * results - on Root or kept from a deleted card, each with a button to clear it for good.
 */
export function CardDataSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const entries = useCardDataEntries();
  const sources = useExternalSources();
  // After Clear all, each asks again what it still has.
  const [round, setRound] = useState(0);
  const song = useSongCacheStats();

  const confirmClear = (what: string, detail: string, run: () => void) => {
    Alert.alert(what, detail, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          haptics.success();
          run();
        },
      },
    ]);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Card data">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <Text style={[styles.intro, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          What your cards have saved. An archived card’s data (what a card held when you archived it) is kept so it comes back if you add the card again - you choose which, if
          there’s more than one. Clear it here to delete it for good. Cards from servers and other apps say for themselves what they keep.
        </Text>

        {entries.length === 0 && sources.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textMuted, fontFamily: fonts.regular }]}>No cards are holding any data.</Text>
        ) : (
          <>
            {entries.map((entry) => {
              const def = WIDGETS[entry.type];
              const parts = [
                entry.onRoot > 0 ? (entry.onRoot === 1 ? 'On Root' : `${entry.onRoot} on Root`) : null,
                entry.kept ? (entry.keptCount > 1 ? `Kept from ${entry.keptCount} archived cards` : 'Kept from an archived card') : null,
                entry.type === 'media' && song.bytes > 0
                  ? `Kept lyrics (${song.lyrics}) and Genius summaries (${song.summaries}), ${formatSize(song.bytes)}`
                  : null,
                formatSize(entry.bytes),
              ].filter(Boolean);
              return (
                <Surface key={entry.type} material="inset" radius={18} style={styles.row}>
                  <def.Icon size={22} color={colors.text} />
                  <View style={styles.text}>
                    <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]}>{def.name}</Text>
                    <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={2}>
                      {parts.join(GAP)}
                    </Text>
                  </View>
                  <PressableSurface
                    material="card"
                    radius={16}
                    style={styles.clear}
                    onPress={() =>
                      confirmClear(
                        `Clear ${def.name} data?`,
                        entry.onRoot > 0
                          ? `${def.name} on Root starts empty again, and anything kept from a deleted card is erased${entry.type === 'media' ? ', along with the kept lyrics and Genius summaries (they’re looked up again when a song plays)' : ''}. This can’t be undone.`
                          : `What ${def.name} has saved is erased. This can’t be undone.`,
                        () => clearCardData(entry.type),
                      )
                    }
                  >
                    <Text style={[styles.clearLabel, { color: colors.danger, fontFamily: fonts.medium }]}>Clear</Text>
                  </PressableSurface>
                </Surface>
              );
            })}

            {/* Only while it's open: each one is asked what it has. */}
            {visible ? sources.map((source) => <ExternalDataRow key={`${source.key} ${round}`} source={source} formatSize={formatSize} />) : null}

            <PressableSurface
              material="inset"
              radius={18}
              style={styles.all}
              onPress={() =>
                confirmClear(
                  'Clear all card data?',
                  `Every card starts empty again, and everything kept from deleted cards is erased. ${
                    sources.length > 0 ? 'Cards from servers and other apps are told to erase what they keep too. ' : ''
                  }Your cards, their positions and your settings stay. This can’t be undone.`,
                  () => {
                    entries.forEach((entry) => clearCardData(entry.type));
                    void clearExternal(sources).then((failed) => {
                      setRound((now) => now + 1);
                      if (failed.length > 0) toast(`${failed.join(', ')} didn’t clear everything. Try again in a moment.`);
                    });
                  },
                )
              }
            >
              <Text style={[styles.allLabel, { color: colors.danger, fontFamily: fonts.semibold }]}>Clear all card data</Text>
            </PressableSurface>
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    gap: 8,
  },
  intro: {
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 4,
    paddingBottom: 6,
  },
  empty: {
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 24,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingLeft: 18,
    paddingRight: 12,
    paddingVertical: 12,
  },
  text: {
    flex: 1,
  },
  name: {
    fontSize: 16,
  },
  sub: {
    fontSize: 12,
  },
  clear: {
    paddingHorizontal: 16,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearLabel: {
    fontSize: 14,
  },
  all: {
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  allLabel: {
    fontSize: 15,
  },
});
