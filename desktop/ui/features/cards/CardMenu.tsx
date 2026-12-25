import { Archive, ArrowDown, ArrowUp, FolderInput, Maximize2, MoreHorizontal, Pin, PinOff, Power, Settings } from 'lucide-react-native';
import { useContext, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { usePinnedStore } from '@/data/pinnedStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { activateCard, canDeactivate, deactivateCard } from '@/root/cardActivity';
import { usePairStore } from '@/root/halfPairs';
import { pinCard } from '@/root/pinCard';
import { retireCard } from '@/root/retireCard';
import { UpsideDownContext } from '@/root/UpsideDownContext';

import { IconButton } from '../../parts/IconButton';
import { openMenu, type MenuItem } from '../../parts/Menu';
import { mouse, type Mouse } from '../../parts/mouse';

import { openCard } from './Pins';

/** Groups there are, to move a card into. Making and naming them is in the card's own settings. */
function groupItems(card: RootCard): MenuItem[] {
  const { cards, setGroup } = useRootStore.getState();
  const names = new Set(cards.flatMap((c) => (c.group && c.group !== card.group ? [c.group] : [])));
  return [
    ...[...names].map((name) => ({ label: `Move to ${name}`, Icon: FolderInput, onPress: () => setGroup(card.id, name) })),
    ...(card.group ? [{ label: `Take out of ${card.group}`, Icon: FolderInput, onPress: () => setGroup(card.id, undefined) }] : []),
  ];
}

/**
 * A card, with what can be done to it on a right click or its "more" button. On the phone you swipe or hold a card for these, which
 * works here too, but nobody would think to with a mouse.
 */
export function WithMenu({ card, children }: { card: RootCard; children: ReactNode }) {
  const [over, setOver] = useState(false);
  const upsideDown = useContext(UpsideDownContext);
  const open = (event: Mouse) => {
    const { cards, moveCard } = useRootStore.getState();
    const at = cards.findIndex((c) => c.id === card.id);
    const up = upsideDown ? 1 : -1;
    const may = (by: number) => cards[at + by] !== undefined;
    const { items, unpinTarget } = usePinnedStore.getState();
    const pinned = items.some((item) => item.kind === 'card' && item.cardId === card.id);
    openMenu(event, [
      { label: 'Open by itself', Icon: Maximize2, onPress: () => openCard(card.id) },
      pinned
        ? { label: 'Unpin', Icon: PinOff, onPress: () => unpinTarget({ kind: 'card', cardId: card.id }) }
        : { label: 'Pin', Icon: Pin, onPress: () => void pinCard(card) },
      { label: 'Settings', Icon: Settings, onPress: () => usePairStore.setState({ settingsFor: card.id }) },
      ...(may(up) ? [{ label: 'Move up', Icon: ArrowUp, onPress: () => moveCard(card.id, up) }] : []),
      ...(may(-up) ? [{ label: 'Move down', Icon: ArrowDown, onPress: () => moveCard(card.id, up === 1 ? -1 : 1) }] : []),
      ...groupItems(card),
      ...(card.deactivated
        ? [{ label: 'Turn on', Icon: Power, onPress: () => activateCard(card) }]
        : canDeactivate(card)
          ? [{ label: 'Turn off', Icon: Power, onPress: () => deactivateCard(card) }]
          : []),
      { label: 'Archive', Icon: Archive, danger: true, onPress: () => retireCard(card) },
    ]);
  };
  return (
    <View {...mouse({ onContextMenu: open, onPointerEnter: () => setOver(true), onPointerLeave: () => setOver(false) })}>
      {children}
      <View style={[styles.more, { opacity: over ? 1 : 0 }]}>
        <IconButton bare size={16} Icon={MoreHorizontal} label="Card options" onPress={open} />
      </View>
    </View>
  );
}

// On the line under the card that says when it changed.
const styles = StyleSheet.create({ more: { position: 'absolute', left: 8, bottom: -4 } });
