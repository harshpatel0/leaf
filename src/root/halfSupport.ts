import type { RootCard } from '@/data/rootStore';
import { WIDGETS } from '@/root/registry';

/**
 * Whether this card can be half width: its widget has a half layout. (An Android widget always can - Android lays it
 * out at whatever width it's given; the width a provider declares is only where it's first placed.)
 */
export function supportsHalf(card: RootCard): boolean {
  const { half } = WIDGETS[card.type];
  return typeof half === 'function' ? half(card) : !!half;
}
