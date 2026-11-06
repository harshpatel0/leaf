import type { RootCard } from '@/data/rootStore';
import { androidFitsHalf } from '@/root/halfPairs';
import { WIDGETS } from '@/root/registry';

/** Whether this card can be half width: its widget has a half layout (and, for an Android widget, it's narrow enough). */
export function supportsHalf(card: RootCard, halfDp: number): boolean {
  if (!WIDGETS[card.type].half) return false;
  return card.type !== 'android' || androidFitsHalf(card, halfDp);
}
