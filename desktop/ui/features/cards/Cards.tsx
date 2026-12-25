import { ChevronDown, ChevronRight, Plus } from 'lucide-react-native';
import { useEffect, useMemo } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { useRootSheetStore, useRootStore, type RootCard } from '@/data/rootStore';
import type { DeskCard } from '@/desk/format';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { usePageTextShadow } from '@/hooks/usePageTextShadow';
import { AddWidgetSheet } from '@/root/AddWidgetSheet';
import { CardFrame } from '@/root/CardFrame';
import { expandForSettings, layoutRows, PAIR_GAP, publishPairs, usePairStore } from '@/root/halfPairs';
import { supportsHalf } from '@/root/halfSupport';
import { RideCards } from '@/root/live/RideCards';
import { RestoreArchiveSheet } from '@/root/RestoreArchiveSheet';
import { WIDGETS } from '@/root/registry';
import { UpsideDownContext } from '@/root/UpsideDownContext';

import { connected, useLink } from '../../link/link';
import { usePrefs } from '../../link/prefs';
import { Button } from '../../parts/Button';
import { Chip } from '../../parts/Chip';
import { Guarded } from '../../parts/Guarded';
import { Glide } from '../../parts/Moving';
import { Plate } from '../../parts/Plate';
import { useSpacing } from '../../parts/widths';
import { TitleText } from '../../parts/TitleText';
import { Faint, Title } from '../../parts/Words';

import { WithMenu } from './CardMenu';
import { drawingFor } from './kinds';
import { lastFirst } from './order';
import { CardPane, openCard } from './Pins';
import { settle, useCards } from './sync';

/** The cards, laid out as Root has them: groups together, and half-width ones side by side. The last is at the top, unless you've chosen otherwise. */
export function Cards() {
  const { list, clashes, hidden } = useCards();
  const here = useLink(connected);
  const mayEdit = useLink((link) => link.may.includes('edit'));
  const cards = useRootStore((state) => state.cards);
  const off = useRootStore((state) => state.disabledWidgets);
  const folded = useRootStore((state) => state.foldedGroups);
  const settingsFor = usePairStore((state) => state.settingsFor);
  const upsideDown = usePrefs((prefs) => prefs.cardOrder === 'lastFirst');
  const spacing = useSpacing();
  useFocus();

  const known = useMemo(() => new Map(list.map((card) => [card.id, card])), [list]);
  const items = useMemo(() => {
    const drawn = new Map(cards.map((card) => [card.id, card]));
    // Leaf's store has your changes that the phone hasn't got yet. A card it doesn't have takes a full row.
    const all = list.map((card) => drawn.get(card.id) ?? ({ ...card, data: {} } as RootCard)).filter((card) => !off.includes(card.type) && !hidden.includes(card.id) && drawingFor(known.get(card.id) ?? (card as DeskCard)).by !== 'none');
    const seen = new Set<string>();
    const rows = all.flatMap((card) => {
      if (!card.group) return [card];
      if (seen.has(card.group)) return [];
      seen.add(card.group);
      const together = all.filter((c) => c.group === card.group);
      return [{ header: card.group, count: together.length }, ...(folded.includes(card.group) ? [] : together)];
    });
    return layoutRows(rows, (card) => drawn.has(card.id) && supportsHalf(card));
  }, [list, known, cards, off, folded, hidden]);
  useEffect(() => publishPairs(items), [items]);

  const draw = (card: RootCard, fill = false) => {
    const sent = known.get(card.id);
    if (!sent) return null;
    return (
      <Guarded key={card.id} retry={card.data}>
        <View nativeID={idOf(card.id)}>
          <Card sent={sent} card={card} fill={fill} />
        </View>
      </Guarded>
    );
  };

  const shown = expandForSettings(items, settingsFor);
  return (
    <UpsideDownContext.Provider value={upsideDown}>
      <View style={styles.head}>
        <View style={styles.fill}>
          <TitleText strong>Cards</TitleText>
        </View>
        {here && mayEdit ? <Chip Icon={Plus} label="Add a card" onPress={() => useRootSheetStore.getState().setAddWidgetOpen(true)} /> : null}
      </View>
      {clashes.map(({ card, title }) => <Clash key={card} card={card} title={title} />)}
      {/* At the end of Root, as on the phone. */}
      {upsideDown ? <RideCards /> : null}
      <Glide style={{ gap: spacing.cards }}>
        {(upsideDown ? lastFirst(shown) : shown).map((item) => {
          switch (item.kind) {
            case 'header':
              return <GroupHeader key={`group:${item.header}`} name={item.header} count={item.count} folded={folded.includes(item.header)} />;
            case 'card':
              return draw(item.card);
            case 'pair':
              return (
                <View key={`${item.a.id}+${item.b.id}`} style={styles.pair}>
                  <View style={styles.fill}>{draw(item.a, true)}</View>
                  <View style={styles.fill}>{draw(item.b, true)}</View>
                </View>
              );
            case 'half':
              return (
                <View key={item.card.id} style={styles.pair}>
                  <View style={styles.fill}>{draw(item.card, true)}</View>
                  <View style={styles.fill} />
                </View>
              );
          }
        })}
      </Glide>
      {upsideDown ? null : <RideCards />}
      {items.length === 0 && here ? <Plate style={styles.panel}><Faint>{list.length === 0 ? 'No cards on your phone’s Root yet.' : 'The cards on your phone’s Root can only be shown there.'}</Faint></Plate> : null}
      <CardPane />
      <AddWidgetSheet />
      <RestoreArchiveSheet />
    </UpsideDownContext.Provider>
  );
}

const idOf = (card: string) => `card:${card}`;

/** Brings a card into view when it's just been added, or something points to it. */
function useFocus() {
  const focus = useRootStore((state) => state.focusCardId);
  useEffect(() => {
    if (!focus) return;
    const { cards, foldedGroups, toggleGroup, setFocusCard } = useRootStore.getState();
    if (useCards.getState().hidden.includes(focus)) {
      openCard(focus);
      return setFocusCard(null);
    }
    const group = cards.find((card) => card.id === focus)?.group;
    if (group && foldedGroups.includes(group)) toggleGroup(group);
    const soon = setTimeout(() => {
      document.getElementById(idOf(focus))?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setFocusCard(null);
    }, 250);
    return () => clearTimeout(soon);
  }, [focus]);
}

function Card({ sent, card, fill }: { sent: DeskCard; card: RootCard; fill: boolean }) {
  // Opened from the menu, a card starts again on its settings, as it does on the phone when its row changes.
  const settings = usePairStore((state) => state.settingsFor === card.id);
  const drawing = drawingFor(sent);
  if (drawing.by === 'leaf') {
    return (
      <WithMenu card={card}>
        <CardFrame key={String(settings)} card={card} fill={fill} />
      </WithMenu>
    );
  }
  if (drawing.by === 'own') return <drawing.Card card={sent} />;
  return null;
}

function GroupHeader({ name, count, folded }: { name: string; count: number; folded: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const shadow = usePageTextShadow();
  const Chevron = folded ? ChevronRight : ChevronDown;
  const text = [shadow, { color: colors.onPageMuted, fontFamily: fonts.semibold, fontSize: 15 }];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: !folded }} onPress={() => useRootStore.getState().toggleGroup(name)} style={styles.group}>
      <Chevron size={18} color={colors.onPageMuted} />
      <Text style={text}>{name}</Text>
      <Text style={text}>{count}</Text>
    </Pressable>
  );
}

function Clash({ card, title }: { card: string; title: string }) {
  return (
    <Plate style={styles.panel}>
      <Title>What do you want to keep?</Title>
      <Faint>{`${title} was changed here and on your phone. You’re seeing this computer’s version.`}</Faint>
      <View style={styles.row}>
        <Button label="Your phone’s" onPress={() => settle(card, 'phone')} />
        <Button label="This computer’s" onPress={() => settle(card, 'computer')} />
      </View>
    </Plate>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 34, paddingLeft: 8 },
  fill: { flex: 1, minWidth: 0 },
  panel: { padding: 20, gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pair: { flexDirection: 'row', alignItems: 'stretch', gap: PAIR_GAP },
  group: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 10 },
});
