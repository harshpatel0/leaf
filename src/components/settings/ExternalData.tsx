import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { answerFor, forgetAnswers } from '@/external/answers';
import { askStored } from '@/external/ask';
import type { CardInfo, StoredItem } from '@/external/format';
import { forgetGlance } from '@/external/glance';
import { NamedIcon } from '@/external/NamedIcon';
import { isAllowed, isExternal, remoteData, sourceIn, sourceName, useRemoteStore, type CardServer } from '@/external/store';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

/** Settings → Card data, for cards from servers and other apps: what each says it keeps, and clearing it there. */

interface Source {
  key: string;
  server: CardServer;
  info: CardInfo;
  /** Its cards on Root. */
  cards: RootCard[];
}

/** Every external card that's on, whether or not it's on Root: what it keeps is there either way. */
export function useExternalSources(): Source[] {
  const servers = useRemoteStore((state) => state.servers);
  const enabled = useRemoteStore((state) => state.enabled);
  const allowHttp = useRemoteStore((state) => state.allowHttp);
  const cards = useRootStore((state) => state.cards);
  return servers.flatMap((server) =>
    server.cards.flatMap((info) => {
      const data = { server: server.id, kind: info.kind };
      if (sourceIn({ servers, allowHttp }, data).gap || !isAllowed(server, enabled)) return [];
      const mine = cards.filter((card) => isExternal(card) && remoteData(card).server === server.id && remoteData(card).kind === info.kind);
      return info.stores || mine.length > 0 ? [{ key: `${server.id}/${info.kind}`, server, info, cards: mine }] : [];
    }),
  );
}

/** What Leaf itself keeps for a card: its settings here, its last answer and the note that came with it. The card stays. */
function clearHere(cards: RootCard[]): void {
  for (const card of cards) {
    forgetAnswers(card.id);
    forgetGlance(card.id);
    useRootStore.getState().updateCardData(card.id, { settings: {} });
  }
}

const hereSize = (cards: RootCard[]) =>
  cards.reduce((sum, card) => {
    const { answer } = answerFor(card.id);
    return sum + JSON.stringify(remoteData(card).settings ?? {}).length + (answer ? JSON.stringify(answer).length : 0);
  }, 0);

/** Clears everything these cards keep, there and in Leaf. Returns the names of any that didn't manage it. */
export async function clearExternal(sources: Source[]): Promise<string[]> {
  const failed = await Promise.all(
    sources.map(async ({ server, info, cards }) => {
      clearHere(cards);
      if (!info.stores) return [];
      try {
        const items = await askStored(server.url, info.kind);
        const ids = items.filter((item) => item.clearable).map((item) => item.id);
        const left = ids.length > 0 ? await askStored(server.url, info.kind, ids) : [];
        return left.some((item) => ids.includes(item.id)) ? [info.title] : [];
      } catch {
        return [info.title];
      }
    }),
  );
  return failed.flat();
}

export function ExternalDataRow({ source: { server, info, cards }, formatSize }: { source: Source; formatSize: (bytes: number) => string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [items, setItems] = useState<StoredItem[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const title = server.titles[info.kind] ?? info.title;
  const from = sourceName(server);
  const { url } = server;
  const { kind, stores } = info;

  useEffect(() => {
    if (!stores) return;
    let gone = false;
    askStored(url, kind)
      .then((found) => !gone && setItems(found))
      .catch((e: unknown) => !gone && setProblem(e instanceof Error ? e.message : 'It couldn’t be reached.'));
    return () => {
      gone = true;
    };
  }, [url, kind, stores]);

  const clear = async (item: StoredItem) => {
    setBusy(true);
    setProblem(null);
    try {
      const left = await askStored(url, kind, [item.id]);
      setItems(left);
      // What it last looked like has the old data in it.
      for (const card of cards) {
        forgetAnswers(card.id);
        forgetGlance(card.id);
      }
      haptics.success();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'It couldn’t be reached.');
    } finally {
      setBusy(false);
    }
  };
  const confirm = (what: string, detail: string, run: () => void) =>
    Alert.alert(what, detail, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: run },
    ]);

  const faint = [styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }];
  const line = (key: string, name: string, detail: string, onClear: (() => void) | null) => (
    <View key={key} style={styles.line}>
      <View style={styles.fill}>
        <Text style={[styles.item, { color: colors.text, fontFamily: fonts.medium }]}>{name}</Text>
        {detail ? <Text style={faint}>{detail}</Text> : null}
      </View>
      {onClear ? (
        <PressableSurface material="card" radius={16} disabled={busy} style={styles.clear} onPress={onClear} accessibilityLabel={`Clear ${name}`}>
          <Text style={[styles.clearLabel, { color: colors.danger, fontFamily: fonts.medium }]}>Clear</Text>
        </PressableSurface>
      ) : null}
    </View>
  );

  return (
    <Surface material="inset" radius={18} style={styles.block}>
      <View style={styles.head}>
        <NamedIcon name={info.icon} size={22} color={colors.text} />
        <View style={styles.fill}>
          <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]}>{title}</Text>
          <Text style={faint} numberOfLines={1} ellipsizeMode="head">{`From ${from}`}</Text>
        </View>
        {busy || (stores && !items && !problem) ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
      </View>
      {items?.map((item) =>
        line(
          item.id,
          item.title,
          [item.text, item.size === null ? null : formatSize(item.size), item.clearable ? null : `Only ${from} can clear this`].filter(Boolean).join(GAP),
          item.clearable ? () => confirm(`Clear ${item.title}?`, `This is kept by ${from}, not by Leaf, and is erased there too. This can’t be undone.`, () => void clear(item)) : null,
        ),
      )}
      {items?.length === 0 ? <Text style={faint}>{`${from} says it isn’t keeping anything.`}</Text> : null}
      {!stores ? <Text style={faint}>{`${from} doesn’t say what it keeps for this card.${server.app ? ' Android’s settings for the app can clear all of its storage.' : ''}`}</Text> : null}
      {problem ? <Text style={[styles.sub, { color: colors.danger, fontFamily: fonts.regular }]}>{problem}</Text> : null}
      {cards.length > 0
        ? line('leaf', 'Kept by Leaf', `Its settings and last answer, ${formatSize(hereSize(cards))}`, () =>
            confirm(`Clear what Leaf keeps for ${title}?`, 'Its settings go back to how they started. The card stays on Root.', () => {
              haptics.success();
              clearHere(cards);
            }),
          )
        : null}
    </Surface>
  );
}

const styles = StyleSheet.create({
  block: { paddingLeft: 18, paddingRight: 12, paddingVertical: 12, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  fill: { flex: 1 },
  name: { fontSize: 16 },
  item: { fontSize: 14 },
  sub: { fontSize: 12, lineHeight: 16 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  clear: { paddingHorizontal: 16, height: 36, alignItems: 'center', justifyContent: 'center' },
  clearLabel: { fontSize: 14 },
});
