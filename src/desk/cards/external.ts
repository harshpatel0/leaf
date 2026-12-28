import { File } from 'expo-file-system';

import { useRootStore, type RootCard } from '@/data/rootStore';
import type { DeskCardKind } from '@/desk/cards/kind';
import type { DeskKitExtra, DeskSource } from '@/desk/format';
import { adoptState, contextOf, hasNews, stateOf, watchAnswers } from '@/external/answers';
import { AskError, relay } from '@/external/ask';
import { LIMITS, settingValue, settingValues, type FieldValue } from '@/external/format';
import { download } from '@/external/pictureFile';
import { isAllowed, isExternal, isHere, isTrusted, remoteData, sourceOf, useRemoteStore, type CardServer, type RemoteCardData } from '@/external/store';

/** On the phone this is the phone itself, and on a computer it would be the computer. */
const isThisDevice = (host: string) => host === 'localhost' || host.endsWith('.localhost') || host.startsWith('127.') || host === '[::1]';

/** An access key never leaves the phone, and only the phone can reach its apps and packs. Those are asked through it. */
const isDirect = (server: CardServer) => !server.app && !server.pack && !server.keyId && !isThisDevice(new URL(server.url).hostname);

function sourceFor(server: CardServer): DeskSource {
  // Only the kinds in use. What else a server offers is of no use there.
  const used = new Set(useRootStore.getState().cards.filter((card) => isExternal(card) && remoteData(card).server === server.id).map((card) => remoteData(card).kind));
  const direct = isDirect(server);
  const { id, url, name, image, on, titles, newer, app, pack } = server;
  return {
    id, name, image, on, titles, newer,
    // It only has to say where the card is from, then.
    url: direct || app || pack ? url : new URL(url).origin,
    cards: server.cards.filter((info) => used.has(info.kind)),
    app: app && { packageName: app.packageName, label: app.label, trusted: isTrusted(app) },
    pack: pack && { here: isHere(pack), code: pack.code, allowed: pack.allowed, sites: pack.sites, online: pack.online },
    direct,
    private: !!server.keyId,
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Only settings the card has, and only what they can be. */
function checked(card: RootCard, patch: Record<string, unknown>): Record<string, unknown> {
  const fields = sourceOf(card).info?.settings ?? [];
  const known = (value: unknown) => (isRecord(value) ? fields.filter((field) => Object.hasOwn(value, field.key)).map((field) => [field, value[field.key]] as const) : []);
  const next = { ...patch };
  if ('settings' in patch) next.settings = Object.fromEntries(known(patch.settings).map(([field, value]): [string, FieldValue] => [field.key, settingValue(field, value)]));
  if ('labels' in patch) next.labels = Object.fromEntries(known(patch.labels).map(([field, names]) => [field.key, isRecord(names) ? Object.fromEntries(Object.entries(names).map(([value, name]) => [value, String(name).slice(0, LIMITS.text)])) : {}]));
  return next;
}

const extras = new Map<string, DeskKitExtra>();
/** The same object until something in it changes. */
function extraOf({ id }: RootCard): DeskKitExtra {
  const now: DeskKitExtra = { state: stateOf(id), news: hasNews(id) };
  const last = extras.get(id);
  if (last && last.state === now.state && last.news === now.news) return last;
  extras.set(id, now);
  return now;
}

/** Cards from servers and other apps: the computer asks their server by itself where it can, and through here where it can't. */
export const external: DeskCardKind = {
  kit: {
    source: (card) => {
      const { server } = sourceOf(card);
      return server && sourceFor(server);
    },
    data: (card) => {
      const { server, kind, ref, settings, labels, glance, assistant, name } = card.data as RemoteCardData & { name?: unknown };
      const from = sourceOf(card).server;
      // The same `ref`, or its server would take it for another card. Asked through here, it's not needed.
      return { server, kind, ref: from && isDirect(from) ? ref : undefined, settings, labels, glance, assistant, name };
    },
    editable: ['settings', 'labels', 'name', 'glance', 'assistant'],
    answer: async (card, { settings, state, ...asked }) => {
      const { server, info, gap } = sourceOf(card);
      if (!server || !info || gap || !isAllowed(server, useRemoteStore.getState().enabled)) throw new AskError('Your phone can’t use this card at the moment.');
      return relay(server.url, info.kind, { ...contextOf(card, info), settings: settingValues(info.settings, settings), state }, asked);
    },
    picture: async (card, src) => {
      const { server, gap } = sourceOf(card);
      if (!server || gap || !isAllowed(server, useRemoteStore.getState().enabled)) return null;
      const uri = await download(server.url, src);
      if (!uri) return null;
      const file = new File(uri);
      const picture = await file.base64();
      file.delete();
      return picture;
    },
  },
  extra: { read: extraOf, watch: watchAnswers },
  editing: checked,
  act: (card, action, value) => {
    if (action !== 'tapped') throw new Error('Update Leaf or LeafDesk');
    adoptState(card.id, typeof value === 'string' ? value.slice(0, LIMITS.state) : null);
  },
};
