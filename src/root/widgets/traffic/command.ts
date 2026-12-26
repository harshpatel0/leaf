/**
 * The Traffic card on Leaf's command line:
 *   traffic · traffic near me          → traffic near you
 *   drive to perth airport · how long to work · eta work
 *   when to leave for work · leave for the airport
 *   traffic from claremont to fremantle
 *   traffic work                        → a Traffic card you named "Work" (or that goes to Work)
 * With a card that already goes there, the preview is its live answer
 * ("34 min · best to leave 17:20"); otherwise it adds a card for the drive.
 */

import { destinationSpot } from '@/assistant/destination';
import { serviceKey } from '@/data/connectionsStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import type { Command } from '@/root/commands';
import { cardName } from '@/root/registry';
import { trafficSummary } from '@/root/widgets/TrafficWidget';
import { CLEARED, trafficTitle, type TrafficData } from '@/root/widgets/traffic/model';
import { toast } from '@/ui/toast';
import { GAP } from '@/utils/gap';
import { online } from '@/utils/offline';

const trafficCards = () => useRootStore.getState().cards.filter((c) => c.type === 'traffic');

/** Bring a card up, open, and into view. */
function focus(id: string) {
  const store = useRootStore.getState();
  store.setCollapsed(id, false);
  store.setFocusCard(id);
}

const norm = (s: string) => s.trim().toLowerCase().replace(/^the\s+/, '');

/** A Traffic card that goes to `place` (by its name, or its destination's). */
function cardFor(place: string, from?: string): RootCard | null {
  const q = norm(place);
  const f = from ? norm(from) : null;
  return (
    trafficCards().find((card) => {
      const data = card.data as TrafficData;
      if (f && !norm(data.from?.name ?? '').startsWith(f)) return false;
      const name = norm(cardName(card));
      const to = data.to ? norm(data.to.name) : '';
      return (name && name.startsWith(q)) || (to && (to.startsWith(q) || q.startsWith(to)));
    }) ?? null
  );
}

/** Where you are, if any Traffic card knows - a new card starts from it, and searches near it. */
function shared(): { here?: TrafficData['here'] } {
  return { here: trafficCards().map((c) => (c.data as TrafficData).here).find(Boolean) };
}

/** A place by name: Curtin means its Bentley campus, and of several by one name (every McDonald's) the closest to you. */
async function lookUp(text: string) {
  return destinationSpot(text, serviceKey('google-maps'), Math.random().toString(36).slice(2), shared().here?.at ?? null);
}

export function trafficCommand(input: string): Command | null {
  // Near you.
  if (/^(?:nearby\s+traffic|traffic(?:\s+(?:near\s*(?:me|by|here)?|nearby|here|around\s+(?:me|here)))?)$/i.test(input)) {
    const card = trafficCards().find((c) => !(c.data as TrafficData).to) ?? null;
    return {
      key: 'traffic:near',
      type: 'traffic',
      title: card ? `Near you${GAP}${trafficSummary(card)}` : 'Traffic near you',
      sub: card ? 'Opens your Traffic card' : 'Adds a Traffic card for the roads around you',
      run: () => {
        if (card) return focus(card.id);
        const id = useRootStore.getState().addCard('traffic', shared());
        focus(id);
      },
    };
  }

  const m =
    /^(?:traffic|drive|driving|route|directions|commute|how\s+long(?:\s+(?:is\s+it|will\s+it\s+take|does\s+it\s+take))?(?:\s+to\s+(?:get|go|drive))?|eta|(?:when\s+(?:should\s+i|to|do\s+i)\s+)?leave)\s+(?:(?:from\s+(.+?)\s+)?(?:to|for)\s+)?(.+)$/i.exec(
      input,
    );
  // "How long until Friday" is a countdown, not a drive.
  if (!m || /^(?:until|till?)\b/i.test(m[2])) return null;
  const from = m[1]?.trim();
  const to = m[2].trim().replace(/^the\s+/i, '');
  if (to.length < 2) return null;
  const leaving = /leave/i.test(input);
  const card = cardFor(to, from);

  if (card) {
    return {
      key: `traffic:card:${card.id}`,
      type: 'traffic',
      title: `${trafficTitle(card)}${GAP}${trafficSummary(card)}`,
      sub: leaving ? 'The best time to leave is on the card' : 'Opens your Traffic card',
      run: () => focus(card.id),
    };
  }

  return {
    key: `traffic:new:${from ?? ''}:${to}`,
    type: 'traffic',
    title: from ? `Drive from ${from} to ${to}` : `Drive to ${to}`,
    sub: leaving ? 'Adds a Traffic card with the best time to leave' : 'Adds a Traffic card: live traffic, best time to leave',
    run: async () => {
      const found = await online(Promise.all([lookUp(to), from ? lookUp(from) : Promise.resolve(null)]));
      if (!found) return;
      const [dest, start] = found;
      if (!dest || (from && !start)) return toast(`Couldn’t find ${dest ? from : to}`);
      const id = useRootStore.getState().addCard('traffic', { ...shared(), ...CLEARED, to: dest, from: start });
      focus(id);
    },
  };
}
