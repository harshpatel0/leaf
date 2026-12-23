import { create } from 'zustand';

import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';

/** The ride whose stops are open on its Root card. Not saved. */
export const useRideView = create<{ open: string | null }>(() => ({ open: null }));

export const toggleRideStops = (id: string) => useRideView.setState((s) => ({ open: s.open === id ? null : id }));

/** From At a Glance (too small to scroll in): the ride's card on Root, with its stops open. */
export function followOnRoot(id: string): void {
  useRideView.setState({ open: id });
  useUiStore.getState().setCurrentPage(PageId.Root);
}
