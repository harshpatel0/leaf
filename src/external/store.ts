import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { mmkvStorage, persistStorage } from '@/data/storage';
import { hostOf, isHttp } from '@/external/address';
import { CARDKIT, type AssistantAction, type CardInfo, type Description, type FieldValue } from '@/external/format';
import { newId } from '@/utils/newId';

/** For a source that's an app on the phone. */
export interface SourceApp {
  packageName: string;
  /** Its name, as Android gives it. */
  label: string;
  /** Who signed the app that was trusted. */
  certificate: string;
  /** The phone it was trusted on (`thisPhone`), so trust doesn't come along in a backup. Null: switched off. */
  trustedOn: string | null;
}

/** For a source that's a card pack (packs.ts). */
export interface SourcePack {
  /** Where its files are. */
  folder: string;
  /** The phone it was added on: a backup brings the entry, not the files. */
  phone: string;
  /** It has code. */
  code: boolean;
  /** You've said its code may run. */
  allowed: boolean;
  /** The sites its code asks to have fetched from, and whether you've said it may. */
  sites: string[];
  online: boolean;
  version: string | null;
  author: string | null;
  about: string | null;
}

/** A source of cards you've added: a server, an app (`app`), or a card pack (`pack`). */
export interface CardServer {
  id: string;
  /** An app's is `app://` and its package. */
  url: string;
  app?: SourceApp;
  pack?: SourcePack;
  /** Whose access key Leaf has for it (seal.ts). The key itself is kept in keys.ts. */
  keyId?: string | null;
  /** What it calls itself. */
  name: string | null;
  /** Its own small picture. Unset: from before Leaf asked for one. */
  image?: string | null;
  /** Every card it offered when last asked. */
  cards: CardInfo[];
  /** The kinds you've switched on. */
  on: string[];
  /** Titles you've typed over the server's own, by kind. */
  titles: Record<string, string>;
  /** What Leaf Assistant can ask each card to do, by kind. */
  actions: Record<string, AssistantAction[]>;
  /** The newer CardKit you've said yes to, by kind. A card that moves on to a newer one still asks again. */
  newer?: Record<string, number>;
  /** When it was last asked what it offers. */
  describedAt: number;
}

/** What a remote card on Root keeps. Its last answer is kept apart (answers.ts), where Leaf Assistant and backups don't look. */
export interface RemoteCardData {
  server?: string;
  kind?: string;
  /** The random id the server knows this card by. */
  ref?: string;
  settings?: Record<string, FieldValue>;
  /** What the picked choices are called, by setting and value: the source may not say again. */
  labels?: Record<string, Record<string, string>>;
  /** False: kept out of At a Glance / Leaf Assistant (its settings). */
  glance?: boolean;
  assistant?: boolean;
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
  addServer: (server: Pick<CardServer, 'url' | 'on' | 'titles' | 'app' | 'pack'>, description: Description) => string;
  /** A newer copy of a pack in place of the one there: its cards on Root stay. */
  replacePack: (id: string, url: string, pack: SourcePack, description: Description) => void;
  allowPack: (id: string, allowed: Partial<Pick<SourcePack, 'allowed' | 'online'>>) => void;
  setApp: (id: string, app: Partial<SourceApp>) => void;
  setKeyId: (id: string, keyId: string | null) => void;
  /** What it offers now; kinds that are gone stay switched on, in case they come back. */
  redescribe: (id: string, description: Description) => void;
  setActions: (id: string, kind: string, actions: AssistantAction[]) => void;
  /** An answer turned out to be for a newer CardKit than it was said to be. */
  setKit: (url: string, kind: string, kit: number) => void;
  /** Use a card made for a newer CardKit anyway, or not after all. */
  setNewer: (id: string, kind: string, use: boolean) => void;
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
      addServer: (server, description) => {
        const id = newId();
        set((state) => ({ servers: [...state.servers, { ...server, ...description, id, actions: {}, describedAt: Date.now() }] }));
        return id;
      },
      // A pack's name is in its metadata.json, not in its list of cards.
      redescribe: (id, description) => set((state) => ({ servers: patch(state.servers, id, (server) => ({ ...description, name: server.pack ? server.name : description.name, describedAt: Date.now() })) })),
      replacePack: (id, url, pack, description) =>
        set((state) => ({ servers: patch(state.servers, id, (server) => ({ ...description, url, pack, actions: {}, describedAt: Date.now(), on: description.cards.map((info) => info.kind).filter((kind) => server.on.includes(kind) || !server.cards.some((old) => old.kind === kind)) })) })),
      allowPack: (id, allowed) => set((state) => ({ servers: patch(state.servers, id, (server) => (server.pack ? { pack: { ...server.pack, ...allowed } } : {})) })),
      setActions: (id, kind, actions) => set((state) => ({ servers: patch(state.servers, id, (server) => ({ actions: { ...server.actions, [kind]: actions } })) })),
      setApp: (id, app) => set((state) => ({ servers: patch(state.servers, id, (server) => (server.app ? { app: { ...server.app, ...app } } : {})) })),
      setKeyId: (id, keyId) => set((state) => ({ servers: patch(state.servers, id, () => ({ keyId })) })),
      setKit: (url, kind, kit) =>
        set((state) => ({ servers: state.servers.map((server) => (server.url === url ? { ...server, cards: server.cards.map((info) => (info.kind === kind ? { ...info, kit } : info)) } : server)) })),
      setNewer: (id, kind, use) =>
        set((state) => ({ servers: patch(state.servers, id, (server) => ({ newer: { ...server.newer, [kind]: use ? (server.cards.find((info) => info.kind === kind)?.kit ?? 0) : 0 } })) })),
      setKindOn: (id, kind, on) =>
        set((state) => ({ servers: patch(state.servers, id, (server) => ({ on: on ? [...server.on.filter((k) => k !== kind), kind] : server.on.filter((k) => k !== kind) })) })),
      removeServer: (id) => set((state) => ({ servers: state.servers.filter((server) => server.id !== id) })),
    }),
    {
      name: 'canopy.remoteCards.v1',
      storage: persistStorage(),
      // Servers saved before cards had At a Glance and Leaf Assistant, or a picture of their own, are asked again soon what they offer.
      merge: (saved, current) => {
        const old = (saved ?? {}) as Partial<RemoteState>;
        const servers = (old.servers ?? []).map((server) => (server.actions && server.image !== undefined ? server : { ...server, actions: server.actions ?? {}, describedAt: 0 }));
        return { ...current, ...old, servers };
      },
      partialize: (state) => ({ enabled: state.enabled, allowHttp: state.allowHttp, servers: state.servers }),
    },
  ),
);

/** Why a remote card can't be asked for, whatever its server says. */
export type RemoteGap = 'no-server' | 'no-kind' | 'off' | 'http' | 'untrusted' | 'missing' | 'newer';

export interface RemoteSource {
  server: CardServer | null;
  info: CardInfo | null;
  gap: RemoteGap | null;
}

const PHONE_KEY = 'remote.phone';
let phone: string | null = null;

/** A random name for this phone's Leaf. It's never sent anywhere, and (not starting with `canopy.`) isn't in backups. */
export function thisPhone(): string {
  phone ??= mmkvStorage.getItem(PHONE_KEY) as string | null;
  if (!phone) {
    phone = `${newId()}${newId()}`;
    void mmkvStorage.setItem(PHONE_KEY, phone);
  }
  return phone;
}

export const isTrusted = (app: SourceApp): boolean => app.trustedOn !== null && app.trustedOn === thisPhone();

/** A pack's files are only on the phone it was added on. */
export const isHere = (pack: SourcePack): boolean => pack.phone === thisPhone();

/** Whether a source may be asked at all: apps you trust, packs added here, and servers while Remote cards is on. */
export const isAllowed = (server: CardServer, remoteOn: boolean): boolean => (server.pack ? isHere(server.pack) : server.app ? isTrusted(server.app) : remoteOn);

/** Where a card comes from, in a word: the app's name, the pack's, or the server's address. SourceName.tsx has the server's own name with it. */
export const sourceName = (server: CardServer): string => server.app?.label ?? (server.pack ? `${server.name} (card pack)` : hostOf(server.url));

/** A card from outside Leaf: from a server (`remote`), an app (`app`) or a card pack (`pack`). */
export const isExternal = (card: RootCard): boolean => card.type === 'remote' || card.type === 'app' || card.type === 'pack';

/** Made for a newer CardKit than this Leaf has, and you haven't said to use it anyway. A Leaf that's newer than the card is fine. */
export const isTooNew = (server: CardServer, info: CardInfo): boolean => (info.kit ?? 1) > Math.max(CARDKIT, server.newer?.[info.kind] ?? 0);

/** The newest CardKit an answer from this card may be for. */
export function kitFor(url: string, kind: string): number {
  const server = useRemoteStore.getState().servers.find((s) => s.url === url);
  return Math.max(CARDKIT, server?.newer?.[kind] ?? 0);
}

export function sourceIn({ servers, allowHttp }: Pick<RemoteState, 'servers' | 'allowHttp'>, data: RemoteCardData): RemoteSource {
  const server = servers.find((s) => s.id === data.server) ?? null;
  const info = server?.cards.find((c) => c.kind === data.kind) ?? null;
  const gap = !server ? 'no-server' : server.app && !isTrusted(server.app) ? 'untrusted' : server.pack && !isHere(server.pack) ? 'missing' : !info ? 'no-kind' : !server.on.includes(info.kind) ? 'off' : isHttp(server.url) && !allowHttp ? 'http' : isTooNew(server, info) ? 'newer' : null;
  return { server, info, gap };
}

export const sourceOf = (card: RootCard): RemoteSource => sourceIn(useRemoteStore.getState(), remoteData(card));
