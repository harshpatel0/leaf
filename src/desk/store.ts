import { create } from 'zustand';

import type { DeskStatus } from '@/native/desk';

/** How LeafDesk is doing. The native side remembers the computers; nothing is saved here. */
export const useDeskStore = create<DeskStatus>()(() => ({ on: false, address: null, pairing: false, problem: null, wifi: true, nearby: true, nearbyProblem: null, direct: true, directAble: false, directAllowed: false, directState: null, cable: true, cableFailed: false, computers: [] }));
