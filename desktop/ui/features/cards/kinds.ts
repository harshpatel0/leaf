import type { ComponentType } from 'react';

import type { DeskCard } from '@/desk/format';
import { WIDGETS } from '@/root/registry';

/**
 * How a card is drawn here. A card from outside Leaf is drawn from what its source says. Any other in Leaf's own registry is drawn by its own code. A type that needs something else
 * goes in DRAWN_BY, and gets the card as the phone sent it, `extra` and all.
 */
const DRAWN_BY: Record<string, ComponentType<{ card: DeskCard }> | undefined> = {};

export type Drawing = { by: 'leaf' } | { by: 'own'; Card: ComponentType<{ card: DeskCard }> } | { by: 'none' };

export function drawingFor(card: DeskCard): Drawing {
  const Card = Object.hasOwn(DRAWN_BY, card.type) ? DRAWN_BY[card.type] : undefined;
  if (Card) return { by: 'own', Card };
  if (card.by === 'kit') return { by: 'leaf' };
  // Left out: only the phone can draw it, or it's of a type this LeafDesk has never heard of.
  return card.by === 'data' && Object.hasOwn(WIDGETS, card.type) ? { by: 'leaf' } : { by: 'none' };
}
