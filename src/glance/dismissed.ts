import { create } from 'zustand';

import type { GlanceItem } from '@/glance/sources';

/** What has been swiped away from At a Glance (strip or shelf): gone until it changes (same card, new text) or the launcher restarts. Not saved. */
export const useDismissed = create<{ sigs: string[] }>(() => ({ sigs: [] }));

export const glanceSig = (it: GlanceItem) => it.sig ?? `${it.id}|${it.title}|${it.text ?? ''}`;

export const dismissGlance = (it: GlanceItem) => useDismissed.setState((s) => ({ sigs: [...s.sigs, glanceSig(it)] }));
