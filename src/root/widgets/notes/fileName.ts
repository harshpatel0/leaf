import { plainTitle } from '@/root/widgets/notes/markdown';

/** What to call a note's file, without its ending. */
export const fileName = (markdown: string): string => plainTitle(markdown, 'Note').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'Note';
