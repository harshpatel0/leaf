import { create } from 'zustand';

import type { WindowFeature } from '../../link/feature';

import { AskButton } from './AskButton';
import { AskLeaf } from './AskLeaf';

export const useAssistant = create<{ open: boolean }>()(() => ({ open: false }));

const close = () => useAssistant.setState({ open: false });

/** Leaf Assistant, which answers on the phone, where your cards and its model are. */
export const assistant: WindowFeature = {
  name: 'assistant',
  start: () => {
    const press = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      useAssistant.setState(({ open }) => ({ open: !open }));
    };
    // Also while you're typing somewhere.
    window.addEventListener('keydown', press, true);
  },
  gone: close,
  Tool: AskButton,
  Over: AskLeaf,
};
