import { create } from 'zustand';

/** The feature whose page is open; null for the first page. */
export const usePages = create<{ open: string | null }>()(() => ({ open: null }));

export const openPage = (name: string | null): void => usePages.setState({ open: name });
