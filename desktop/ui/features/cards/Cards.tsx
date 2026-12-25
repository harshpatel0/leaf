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
import { Surface } from '@/ui/Surface';

import { connected, useLink } from '../../link/link';
import { Button } from '../../parts/Button';
import { Chip } from '../../parts/Chip';
import { TitleText } from '../../parts/TitleText';
import { Faint, Title } from '../../parts/Words';

import { CardGuard } from './CardGuard';
import { WithMenu } from './CardMenu';
import { drawingFor } from './kinds';
import { archiveHere, settle, useCards } from './sync';

/** The cards, laid out as Root has them: groups together, and half-width ones side by side. */
export function Cards() {
  const { list, clashes } = useCards();
  const here = useLink(connected);
  const mayEdit = useLink((link) => link.may.includes('edit'));
  const cards = useRootStore((state) => state.cards);
  const off = useRootStore((state) => state.disabledWidgets);
  const folded = useRootStore((state) => state.foldedGroups);
  const settingsFor = usePairStore((state) => state.settingsFor);
  useFocus();

  const known = useMemo(() => new Map(list.map((card) => [card.id, card])), [list]);
  const items = useMemo(() => {
    const drawn = new Map(cards.map((card) => [card.id, card]));
    // Leaf's store has your changes that the phone hasn't got yet. A card it doesn't have takes a full row.
    const all = list.map((card) => drawn.get(card.id) ?? ({ ...card, data: {} } as RootCard)).filter((card) => !off.includes(card.type));
    const seen = new Set<string>();
    const rows = all.flatMap((card) => {
      if (!card.group) return [card];
      if (seen.has(card.group)) return [];
      seen.add(card.group);
      const together = all.filter((c) => c.group === card.group);
      return [{ header: card.group, count: together.length }, ...(folded.includes(card.group) ? [] : together)];
    });
    return layoutRows(rows, (card) => drawn.has(card.id) && supportsHalf(card));
  }, [list, cards, off, folded]);
  useEffect(() => publishPairs(items), [items]);

  const draw = (card: RootCard, fill = false) => {
    const sent = known.get(card.id);
    if (!sent) return null;
    return (
      <CardGuard key={card.id} title={sent.title} retry={card.data}>
        <View nativeID={idOf(card.id)}>
          <Card sent={sent} card={card} fill={fill} />
        </View>
      </CardGuard>
    );
  };

  return (
    <>
      <View style={styles.head}>
        <View style={styles.fill}>
          <TitleText strong>Cards</TitleText>
        </View>
        {here && mayEdit ? <Chip Icon={Plus} label="Add a card" onPress={() => useRootSheetStore.getState().setAddWidgetOpen(true)} /> : null}
      </View>
      {clashes.map(({ card, title }) => <Clash key={card} card={card} title={title} />)}
      <View>
        {expandForSettings(items, settingsFor).map((item) => {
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
      </View>
      <RideCards />
      {list.length === 0 && here ? <Surface material="card" radius={26} style={styles.panel}><Faint>No cards on your phone’s Root yet.</Faint></Surface> : null}
      <AddWidgetSheet />
      <RestoreArchiveSheet />
    </>
  );
}

const idOf = (card: string) => `card:${card}`;

/** Brings a card into view when it's just been added, or something points to it. */
function useFocus() {
  const focus = useRootStore((state) => state.focusCardId);
  useEffect(() => {
    if (!focus) return;
    const { cards, foldedGroups, toggleGroup } = useRootStore.getState();
    const group = cards.find((card) => card.id === focus)?.group;
    if (group && foldedGroups.includes(group)) toggleGroup(group);
    const soon = setTimeout(() => {
      document.getElementById(idOf(focus))?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      useRootStore.getState().setFocusCard(null);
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
  return <PhoneOnly card={sent} />;
}

/** One from another app on the phone, or of a type this LeafDesk has never heard of. */
function PhoneOnly({ card }: { card: DeskCard }) {
  const android = card.type === 'android';
  const mayEdit = useLink((link) => link.may.includes('edit'));
  const why = android
    ? 'This is a widget from another app on your phone, which only the phone can draw.'
    : Object.hasOwn(WIDGETS, card.type)
      ? 'Update Leaf on your phone to use this card here.'
      : 'Update LeafDesk to use this card here.';
  return (
    <Surface material="card" radius={26} style={[styles.panel, styles.under]}>
      <Title>{card.title}</Title>
      {card.summary ? <Faint>{card.summary}</Faint> : null}
      <Faint>{why}</Faint>
      {android && mayEdit ? (
        <View style={styles.row}>
          <Button
            label="Remove it"
            onPress={() =>
              Alert.alert(`Remove ${card.title}?`, 'It goes from your phone too. You can add it again there.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Remove', style: 'destructive', onPress: () => archiveHere(card.id) },
              ])
            }
          />
        </View>
      ) : null}
    </Surface>
  );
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
    <Surface material="card" radius={26} style={styles.panel}>
      <Title>What do you want to keep?</Title>
      <Faint>{`${title} was changed here and on your phone. You’re seeing this computer’s version.`}</Faint>
      <View style={styles.row}>
        <Button label="Your phone’s" onPress={() => settle(card, 'phone')} />
        <Button label="This computer’s" onPress={() => settle(card, 'computer')} />
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 34, paddingLeft: 8 },
  fill: { flex: 1, minWidth: 0 },
  panel: { padding: 20, gap: 8 },
  under: { marginBottom: 26 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pair: { flexDirection: 'row', alignItems: 'stretch', gap: PAIR_GAP },
  group: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 10 },
});
