import type { ComponentType, ReactNode } from 'react';
import { createElement } from 'react';

export interface PinnedCardRendererProps {
  cardId: string;
}

/**
 * How pinned Root cards render as slim strips on Tiles. The Root card
 * framework registers one renderer (it knows every card's type and data);
 * until it does, pinned cards simply don't render. Keeping this a registry
 * means Tiles never imports Root.
 */
let cardRenderer: ComponentType<PinnedCardRendererProps> | null = null;

export function registerPinnedCardRenderer(renderer: ComponentType<PinnedCardRendererProps>): void {
  cardRenderer = renderer;
}

export function hasPinnedCardRenderer(): boolean {
  return cardRenderer !== null;
}

/** The element for one pinned card, or null before Root has registered. */
export function renderPinnedCard(cardId: string, key?: string): ReactNode {
  return cardRenderer ? createElement(cardRenderer, { cardId, key }) : null;
}
