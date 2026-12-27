/** What the page around the phone can ask of it (site/scripts/home.ts). */
import { useAssistantSheet } from '@/assistant/store';
import { PageId } from '@/consts/pages';
import type { ThemeId } from '@/consts/colors';
import { useMessagesStore } from '@/data/messagesStore';
import { useTilesStore } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';

import { DRAWERS } from '../made/cards';
import { pkg } from '../made/apps';
import { messageArrives } from '../made/people';

import { toNewest } from './feed';
import { drag, find, letGo, newestField, type } from './hands';
import { goHome, launch } from './launch';
import { useSearching } from './Search';

const PAGES = { root: PageId.Root, tiles: PageId.Tiles, drawer: PageId.Drawer };
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
let step = 0;

export const tour = {
  /** Back to how it was at the start of a step. */
  home(): void {
    step += 1;
    letGo();
    useSearching.setState({ words: null });
    useMessagesStore.getState().setOpen(false);
    useTilesStore.setState({ openDrawerIds: [] });
    useAssistantSheet.getState().hide();
    goHome();
  },
  page(name: keyof typeof PAGES): void {
    if (name === 'root') toNewest();
    useUiStore.getState().setCurrentPage(PAGES[name]);
  },
  drawer(index: number): void {
    useTilesStore.setState({ openDrawerIds: [DRAWERS[index].id] });
  },
  search(words: string): void {
    useSearching.setState({ words });
  },
  /** Asks Leaf Assistant, letter by letter. */
  async ask(words: string): Promise<void> {
    const mine = (step += 1);
    useAssistantSheet.getState().show();
    for (let i = 0, field; i < words.length; i++) {
      await wait(i ? 45 : 600);
      if (mine !== step) return;
      field = newestField();
      if (field) type(field, words.slice(0, i + 1));
    }
  },
  message: messageArrives,
  breathe: () => launch(pkg('Instagram')),
  /** Swipes a card open, for what's under it. */
  async slide(title: string): Promise<void> {
    const mine = (step += 1);
    await wait(900);
    const on = find(title);
    if (mine !== step || !on) return;
    const y = on.top + on.height / 2;
    await drag([60, y], [250, y], 700);
  },
  wear(look: { theme?: ThemeId; accent?: string }): void {
    useUiStore.setState(look);
  },
  /** Says which theme it's in, now and whenever that changes. */
  onTheme(tell: (theme: ThemeId) => void): void {
    tell(useUiStore.getState().theme);
    useUiStore.subscribe((now, before) => now.theme !== before.theme && tell(now.theme));
  },
};
export type Tour = typeof tour;
