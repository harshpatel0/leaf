import { StyleSheet, View } from 'react-native';

import { useRootStore } from '@/data/rootStore';
import type { DeskCard } from '@/desk/format';
import { CardFrame } from '@/root/CardFrame';
import { Surface } from '@/ui/Surface';

import { connected, useLink } from '../../link/link';
import { Button } from '../../parts/Button';
import { Faint, Title } from '../../parts/Words';

import { CardGuard } from './CardGuard';
import { drawingFor } from './kinds';
import { settle, useCards } from './sync';

export function Cards() {
  const { list, clashes } = useCards();
  const here = useLink(connected);
  return (
    <>
      {clashes.map(({ card, title }) => <Clash key={card} card={card} title={title} />)}
      {list.map((card) => (
        <CardGuard key={card.id} title={card.title} retry={card.data}>
          <Card card={card} />
        </CardGuard>
      ))}
      {list.length === 0 && here ? <Faint>No cards on your phone’s Root yet.</Faint> : null}
    </>
  );
}

function Card({ card }: { card: DeskCard }) {
  const drawing = drawingFor(card);
  if (drawing.by === 'leaf') return <LeafCard id={card.id} />;
  if (drawing.by === 'own') return <drawing.Card card={card} />;
  return (
    <Surface material="card" radius={26} style={styles.panel}>
      <Title>{card.title}</Title>
      {card.summary ? <Faint>{card.summary}</Faint> : null}
      <Faint>{card.by === 'data' ? 'Update LeafDesk to use this card here.' : 'This card works on your phone only.'}</Faint>
    </Surface>
  );
}

/** Drawn by Leaf's code, from Leaf's store: that's where it has your changes that the phone hasn't got yet. */
function LeafCard({ id }: { id: string }) {
  const card = useRootStore((state) => state.cards.find((c) => c.id === id));
  return card ? <CardFrame card={card} /> : null;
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
  panel: { padding: 20, gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
