import { Maximize2, PinOff } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { create } from 'zustand';

import { usePinnedStore } from '@/data/pinnedStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { CardFrame } from '@/root/CardFrame';
import { PinnedRootCard } from '@/root/PinnedCardStrip';

import { Guarded } from '../../parts/Guarded';
import { openMenu } from '../../parts/Menu';
import { elementOf, mouse } from '../../parts/mouse';

const usePane = create<{ open: string | null }>()(() => ({ open: null }));

/** Opens a card by itself, as large as on a phone. */
export const openCard = (card: string): void => usePane.setState({ open: card });
const close = () => usePane.setState({ open: null });

const PRESSED = 'button, [tabindex="0"]';

/**
 * A pin, as Leaf draws it. On the phone a press does whatever suits its type, mostly leading to the card on Root. Here it opens the card, unless it's
 * on a button of the pin's own, such as a timer's.
 */
function Pin({ card }: { card: RootCard }) {
  const ref = useRef<View>(null);
  useEffect(() => {
    const pin = elementOf(ref);
    if (!pin) return;
    const click = (event: MouseEvent) => {
      const on = event.target instanceof Element ? event.target.closest(PRESSED) : null;
      if (on && pin.contains(on) && on.getBoundingClientRect().width < pin.clientWidth / 2) return;
      event.stopPropagation();
      openCard(card.id);
    };
    // Before the pin itself hears it.
    pin.addEventListener('click', click, true);
    return () => pin.removeEventListener('click', click, true);
  }, [card.id]);
  return (
    <View
      ref={ref}
      style={styles.pin}
      {...mouse({
        onContextMenu: (event) =>
          openMenu(event, [
            { label: 'Open', Icon: Maximize2, onPress: () => openCard(card.id) },
            { label: 'Unpin', Icon: PinOff, onPress: () => usePinnedStore.getState().unpinTarget({ kind: 'card', cardId: card.id }) },
          ]),
      })}
    >
      <Guarded retry={card.data}>
        <PinnedRootCard cardId={card.id} />
      </Guarded>
    </View>
  );
}

/** The cards you've pinned to Tiles, across the top, each as the line it is there. */
export function Pins({ packed = false }: { packed?: boolean }) {
  const items = usePinnedStore((state) => state.items);
  const cards = useRootStore((state) => state.cards);
  const off = useRootStore((state) => state.disabledWidgets);
  const pinned = items.flatMap((item) => (item.kind === 'card' ? (cards.find(({ id, type, deactivated }) => id === item.cardId && !deactivated && !off.includes(type)) ?? []) : []));
  if (pinned.length === 0) return null;
  return (
    <ScrollView style={[styles.all, packed && styles.allPacked]} contentContainerStyle={[styles.pins, packed && styles.packed]} showsVerticalScrollIndicator={false}>
      {pinned.map((card) => <Pin key={card.id} card={card} />)}
    </ScrollView>
  );
}

/** The same in the tray's window, which has less room: hardly a gap between them. */
export const PackedPins = () => <Pins packed />;

/** The card that's open by itself. */
export function CardPane() {
  const { open } = usePane();
  const card = useRootStore((state) => state.cards.find(({ id }) => id === open));
  return card ? <Guarded key={card.id} retry={card.data}><CardFrame card={card} alone={close} /></Guarded> : null;
}

const styles = StyleSheet.create({
  // Three rows, and a bit of the next to show there's more.
  all: { flexGrow: 0, maxHeight: 208 },
  pins: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 270px), 1fr))', gap: 8 } as object,
  // Four, and a bit of the next.
  allPacked: { maxHeight: 240 },
  packed: { gap: 2 },
  pin: { minWidth: 0 },
});
