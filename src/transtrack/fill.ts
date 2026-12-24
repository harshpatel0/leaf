import { inkFor } from '@/consts/colors';
import type { Bullet, FeedLines, Journey, JourneysAnswer, JourneyStop, Ride } from '@/transtrack/feed';

/** `/journeys` as a TransTrack from before rides in full, leave alerts and actions tells it: those fields are missing. */
type Sent<T, Always extends keyof T> = Pick<T, Always> & Partial<T>;
type SentRide = Sent<Ride, 'id' | 'journeyId' | 'vehicle' | 'place' | 'boardAt' | 'arriveAt' | 'boarded' | 'note'>;
type SentStop = Omit<JourneyStop, 'getOff' | 'following' | 'triedAt' | 'alerts' | 'weather'> & Partial<JourneyStop>;
export type SentJourneys = Omit<JourneysAnswer, 'journeys' | 'rides' | 'leave' | 'alertsAt' | 'actions'> & {
  journeys?: (Omit<Journey, 'stops' | 'alerts'> & { stops: SentStop[]; alerts?: Journey['alerts'] })[];
  rides?: SentRide[];
  leave?: JourneysAnswer['leave'];
  alertsAt?: number | null;
  actions?: JourneysAnswer['actions'];
};

const BUS_COLOR = '#7A7A7A';

/** A ride's marker worked out from its words: "Yanchep Line to Perth" has a line's name in it, "Bus 950 to Morley" a number. */
function bulletFor(vehicle: string, lines: FeedLines): Bullet {
  const line = Object.keys(lines).find((name) => vehicle.startsWith(name));
  const color = line ? lines[line].color : BUS_COLOR;
  const text = line ? lines[line].glyph : (/^Bus (\w+)/.exec(vehicle)?.[1] ?? (/\bCAT\b/.test(vehicle) ? 'CAT' : ''));
  return { text, color, ink: inkFor(color) };
}

function fillRide(ride: SentRide, lines: FeedLines): Ride {
  const bullet = ride.bullet ?? bulletFor(ride.vehicle, lines);
  const isTrain = Object.keys(lines).some((name) => ride.vehicle.startsWith(name));
  return { kind: isTrain ? 'train' : 'bus', color: bullet.color, from: '', fromStand: null, placeStand: null, transfer: null, stops: [], ...ride, bullet };
}

/** The whole answer, with what this TransTrack doesn't say yet left empty, so nothing that shows it has to check. */
export function fillJourneys(sent: SentJourneys): JourneysAnswer {
  const lines = sent.lines ?? {};
  return {
    ...sent,
    lines,
    journeys: (sent.journeys ?? []).map((j) => ({ ...j, alerts: j.alerts ?? [], stops: j.stops.map((s) => ({ ...s, getOff: s.getOff ?? null, following: s.following ?? false, triedAt: s.triedAt ?? null, alerts: s.alerts ?? [], weather: s.weather ?? null })) })),
    rides: (sent.rides ?? []).map((r) => fillRide(r, lines)),
    leave: sent.leave ?? [],
    alertsAt: sent.alertsAt ?? null,
    actions: sent.actions ?? [],
  };
}
