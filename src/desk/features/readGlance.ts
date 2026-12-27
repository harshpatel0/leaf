import { currentMedia, visibleLive } from '@/data/liveStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import type { DeskGlance } from '@/desk/format';
import { knownGlance } from '@/external/glance';
import { NO_DESK } from '@/glance/desk';
import { glanceSig, useDismissed } from '@/glance/dismissed';
import { buildGlance, type GlanceItem, type GlanceSourceId } from '@/glance/sources';
import { getActiveNotifications, getLiveNotifications, getMediaSessions, getSmsCodes } from '@/native/notifications';
import { refreshCalendarCache, useCalendarCache } from '@/root/widgets/calendar/upcoming';
import { currentLeave, currentRides } from '@/transtrack/describe';
import { refreshTransTrack, transTrackOn, useTransTrackStore } from '@/transtrack/store';

/** Only a notification over again: the computer has those already, to answer too. */
const NOTIFICATIONS: GlanceSourceId[] = ['messages', 'calls', 'parcels', 'apps'];
/** About the computers themselves. What one copied is no business of another's. */
const ITSELF: GlanceSourceId = 'desk';
/** Read from notifications and texts, so only for computers that may see those. */
const FROM_SHADE: GlanceSourceId[] = ['codes', 'live', 'media'];

/** The type of card each kind comes from. The rest say which card in their id. */
const CARD_OF: Partial<Record<GlanceSourceId, RootCard['type']>> = {
  calendar: 'calendar',
  todos: 'todo',
  countdowns: 'countdown',
  weather: 'weather',
  leave: 'transtrack',
  media: 'media',
};

const nothing = () => {};

/** At a Glance as it is on Tiles (src/glance/useGlanceItems.ts), read once. It asks nothing of the internet: that's for when Tiles is showing. */
export async function glanceNow(mayReadShade: boolean): Promise<GlanceItem[]> {
  const { glanceOff, liveInGlance, mediaInGlance, smsCodes, progressAsLive, liveHiddenPackages } = useUiStore.getState();
  const off: string[] = [...glanceOff, ITSELF, ...NOTIFICATIONS, ...(mayReadShade ? [] : FROM_SHADE)];
  const on = (source: GlanceSourceId) => !off.includes(source);
  const root = useRootStore.getState();
  const cards = root.cards.filter((card) => !root.disabledWidgets.includes(card.type));
  const wantsLive = on('live') && liveInGlance;
  const wantsMedia = on('media') && mediaInGlance;
  const wantsRides = on('leave') && transTrackOn(root);
  // With the Calendar card's own settings: they share what was read.
  const { hiddenCalendarIds = [], hideAllDay = false } = (root.cards.find((card) => card.type === 'calendar')?.data ?? {}) as { hiddenCalendarIds?: string[]; hideAllDay?: boolean };
  const [notifs, live, media] = await Promise.all([
    on('codes') ? getActiveNotifications().catch(() => []) : [],
    wantsLive ? getLiveNotifications(progressAsLive).catch(() => []) : [],
    wantsLive || wantsMedia ? getMediaSessions().catch(() => []) : [],
    on('calendar') ? refreshCalendarCache(hiddenCalendarIds, hideAllDay).catch(nothing) : null,
    wantsRides ? refreshTransTrack().catch(nothing) : null,
  ]);
  const now = Date.now();
  const journeys = wantsRides ? useTransTrackStore.getState().answer : null;
  const dismissed = useDismissed.getState().sigs;
  return buildGlance({
    now,
    off,
    cards,
    events: useCalendarCache.getState().events,
    notifs,
    smsCodes: on('codes') && smsCodes ? getSmsCodes() : [],
    chats: [],
    live: visibleLive(live, media, liveHiddenPackages),
    liveInGlance,
    media: currentMedia(media),
    mediaInGlance,
    apps: [],
    appInfo: (packageName) => ({ label: packageName, iconUri: null }),
    rides: currentRides(journeys, now),
    remote: on('remote') ? knownGlance(cards, now) : [],
    leave: currentLeave(journeys, now),
    desk: NO_DESK,
    // Only the phone can install it.
    update: null,
    openUpdate: nothing,
    openNews: nothing,
    copy: nothing,
    open: nothing,
  }).filter((item) => !dismissed.includes(glanceSig(item)));
}

function cardOf({ id, source }: GlanceItem): string | null {
  const { cards } = useRootStore.getState();
  const type = CARD_OF[source];
  // "remote:<card>:<item>", "traffic:<card>", "sports:<card>".
  const found = type ? cards.find((card) => card.type === type && !card.deactivated) : cards.find((card) => card.id === id.split(':')[1]);
  return found?.id ?? null;
}

/** For a code, the text says to tap it: what to do is up to the computer. */
const HOW = /\. Tap to copy$/;

export const forDesk = (item: GlanceItem): DeskGlance => ({
  id: item.id,
  source: item.source,
  title: item.title,
  text: item.text?.replace(HOW, ''),
  code: item.code,
  card: cardOf(item),
});
