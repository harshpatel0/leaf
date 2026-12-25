import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { persistStorage } from '@/data/storage';
import { isHttp } from '@/external/address';
import type { CardInfo, Description, SettingValue } from '@/external/format';
import { newId } from '@/utils/newId';

/** A server of cards you've added. */
export interface CardServer {
  id: string;
  url: string;
  /** What it calls itself. */
  name: string | null;
  /** Every card it offered when last asked. */
  cards: CardInfo[];
  /** The kinds you've switched on. */
  on: string[];
  /** Titles you've typed over the server's own, by kind. */
  titles: Record<string, string>;
  /** When it was last asked what it offers. */
  describedAt: number;
}

/** What a remote card on Root keeps. Its last answer is kept apart (answers.ts), where Leaf Assistant and backups don't look. */
export interface RemoteCardData {
  server?: string;
  kind?: string;
  /** The random id the server knows this card by. */
  ref?: string;
  settings?: Record<string, SettingValue>;
}

export const remoteData = (card: RootCard): RemoteCardData => card.data as RemoteCardData;

interface RemoteState {
  /** Settings → Backup & advanced → Remote cards. */
  enabled: boolean;
  /** Plain http too, for servers on the home network or Tailscale. */
  allowHttp: boolean;
  servers: CardServer[];
  setEnabled: (enabled: boolean) => void;
  setAllowHttp: (allowHttp: boolean) => void;
  addServer: (url: string, description: Description, on: string[], titles: Record<string, string>) => void;
  /** What it offers now; kinds that are gone stay switched on, in case they come back. */
  redescribe: (id: string, description: Description) => void;
  setKindOn: (id: string, kind: string, on: boolean) => void;
  removeServer: (id: string) => void;
}

const patch = (servers: CardServer[], id: string, change: (server: CardServer) => Partial<CardServer>) =>
  servers.map((server) => (server.id === id ? { ...server, ...change(server) } : server));

export const useRemoteStore = create<RemoteState>()(
  persist(
    (set) => ({
      enabled: false,
      allowHttp: false,
      setAllowHttp: (allowHttp) => set({ allowHttp }),
      servers: [],
      setEnabled: (enabled) => {
        set({ enabled });
        // Like any kind of card that's switched off, its cards leave Root (and keep their settings) until it's back on.
        useRootStore.getState().setWidgetEnabled('remote', enabled);
      },
      addServer: (url, description, on, titles) =>
        set((state) => ({
          servers: [...state.servers, { id: newId(), url, name: description.name, cards: description.cards, on, titles, describedAt: Date.now() }],
        })),
      redescribe: (id, description) =>
        set((state) => ({ servers: patch(state.servers, id, () => ({ name: description.name, cards: description.cards, describedAt: Date.now() })) })),
      setKindOn: (id, kind, on) =>
        set((state) => ({ servers: patch(state.servers, id, (server) => ({ on: on ? [...server.on.filter((k) => k !== kind), kind] : server.on.filter((k) => k !== kind) })) })),
      removeServer: (id) => set((state) => ({ servers: state.servers.filter((server) => server.id !== id) })),
    }),
    {
      name: 'canopy.remoteCards.v1',
      storage: persistStorage(),
      partialize: (state) => ({ enabled: state.enabled, allowHttp: state.allowHttp, servers: state.servers }),
    },
  ),
);

/** Why a remote card can't be asked for, whatever its server says. */
export type RemoteGap = 'no-server' | 'no-kind' | 'off' | 'http';

export interface RemoteSource {
  server: CardServer | null;
  info: CardInfo | null;
  gap: RemoteGap | null;
}

export function sourceIn({ servers, allowHttp }: Pick<RemoteState, 'servers' | 'allowHttp'>, data: RemoteCardData): RemoteSource {
  const server = servers.find((s) => s.id === data.server) ?? null;
  const info = server?.cards.find((c) => c.kind === data.kind) ?? null;
  const gap = !server ? 'no-server' : !info ? 'no-kind' : !server.on.includes(info.kind) ? 'off' : isHttp(server.url) && !allowHttp ? 'http' : null;
  return { server, info, gap };
}

export const sourceOf = (card: RootCard): RemoteSource => sourceIn(useRemoteStore.getState(), remoteData(card));
