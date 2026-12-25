import type { Looked, Lookup } from '@/assistant/lookups';
import { askTransTrack, PROBLEM_TEXT, type FeedResult } from '@/transtrack/ask';
import { inMinutes, nearestStop, statusOf, upcoming, whereTo } from '@/transtrack/describe';
import type { Board, Departure, FeedHead, JourneysAnswer, RouteAnswer, RouteVehicle, SearchAnswer, SearchHit, StationAnswer, StopAnswer } from '@/transtrack/feed';
import { GAP } from '@/utils/gap';

/** Leaf Assistant's transport questions, answered by TransTrack. */

const say = (text: string, lines: string[] = []): Looked => ({ say: text, lines, keep: null });

/** Why there's no answer, when there isn't one; null when there is. */
function trouble(result: FeedResult<FeedHead>): Looked | null {
  if (!result.answer) return say(PROBLEM_TEXT[result.problem]);
  if (result.answer.status === 'no_timetable') return say('TransTrack hasn’t downloaded the timetable yet.', ['Open TransTrack to get it.']);
  if (result.answer.status === 'loading') return say('TransTrack is still working that out.', ['Ask again in a moment.']);
  return null;
}

const lineFor = (d: Departure, now: number, withRoute: boolean) =>
  [`${withRoute && d.route ? `${d.route} ` : ''}to ${d.to} ${inMinutes(d, now)}`, d.platform ? `platform ${d.platform}` : null, statusOf(d)?.text].filter(Boolean).join(GAP);

/** What's leaving a place, soonest first; only `route` when one was asked for. */
function boardAnswer(name: string, board: Board, link: string, route: string | null): Looked {
  const now = Date.now();
  const all = upcoming(board, now).filter((d) => !route || d.route.toUpperCase() === route);
  const next = all.find((d) => !d.cancelled);
  const opens = [{ label: 'Open in TransTrack', url: link }];
  if (!next) return { ...say(`No ${route ?? 'departures'} from ${name} soon.`, all.slice(0, 3).map((d) => lineFor(d, now, true))), opens };
  return {
    say: `${name}: ${next.route ? `${next.route} ` : ''}${inMinutes(next, now)}`,
    lines: [...all.slice(0, 4).map((d) => lineFor(d, now, true)), ...(board.source === 'timetable' ? ['By the timetable, not live.'] : [])],
    keep: null,
    opens,
  };
}

const RE_PLACE = /\b(?:(?:leaving\s+)?(?:from|at)|leaving)\s+(?:the\s+)?(.+?)(?:\s+(?:today|tonight|now|please|soon))*\s*[?.!]*$/i;
const RE_CLOCK = /^\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?$/i;
/** "stop 12345", or the five digits on the sign alone. */
const RE_STOP_NUMBER = /\b(?:stop\s+(?:number\s+)?(\d{3,6})|(\d{5}))\b/i;
const RE_ROUTE = /\b(?:next|the|bus|route)\s+(?:bus\s+|route\s+)?(\d{1,3}[a-z]?)\b(?!\s*(?:am|pm|:|min))/i;

/** The place a question names ("next train from Claremont" → "Claremont", "stop 12345" → "12345"); null when it means your own stops. */
export function placeIn(question: string): string | null {
  const number = RE_STOP_NUMBER.exec(question);
  if (number) return number[1] ?? number[2];
  const place = RE_PLACE.exec(question)?.[1].trim();
  if (!place || RE_CLOCK.test(place) || /^(?:here|home|work|my\b.*)$/i.test(place)) return null;
  return place;
}

/** The stop or station a search most likely meant: a station for a train, a stop for a bus, else the best of either. */
function pickPlace(hits: SearchHit[], question: string): SearchHit | null {
  const places = hits.filter((h) => h.kind === 'station' || h.kind === 'stop');
  const wanted = /\btrains?\b/i.test(question) ? 'station' : /\bbus(?:es)?\b/i.test(question) ? 'stop' : null;
  return places.find((h) => h.kind === wanted) ?? places[0] ?? null;
}

/** "Next train from Claremont", "what's at stop 12345": any stop or station, whether or not you follow it. */
export function placeLookup(place: string, question: string): Lookup {
  return {
    name: `departures from ${place}`,
    run: async () => {
      const search = await askTransTrack<SearchAnswer>(`search?q=${encodeURIComponent(place)}`);
      const problem = trouble(search);
      if (problem) return problem;
      const hit = pickPlace(search.answer?.results ?? [], question);
      if (!hit) return null;
      const route = RE_ROUTE.exec(question)?.[1].toUpperCase() ?? null;
      const path = `${hit.kind}/${encodeURIComponent(hit.id)}`;
      const found = hit.kind === 'station' ? await askTransTrack<StationAnswer>(path) : await askTransTrack<StopAnswer>(path);
      const wrong = trouble(found);
      if (wrong) return wrong;
      const board = found.answer && ('station' in found.answer ? found.answer.station : found.answer.stop);
      return board ? boardAnswer(board.name, board, board.link, route) : null;
    },
  };
}

/** "When's my next train": your own journeys, from the stop you're nearest to. */
export function journeysLookup(question: string): Lookup {
  return {
    name: 'your journeys',
    run: async () => {
      const result = await askTransTrack<JourneysAnswer>('journeys');
      const problem = trouble(result);
      if (problem) return problem;
      const wanted = /\btrains?\b/i.test(question) ? 'train' : /\bbus(?:es)?\b/i.test(question) ? 'bus' : null;
      const stops = (result.answer?.journeys ?? []).flatMap((j) => j.stops).filter((s) => !wanted || s.kind === wanted);
      const stop = nearestStop(stops);
      if (!stop) return say(`You have no ${wanted ? `${wanted} stops` : 'journeys'} in TransTrack yet.`, ['Name a stop or station, or add one in TransTrack.']);
      const now = Date.now();
      const coming = upcoming(stop, now);
      const next = coming.find((d) => !d.cancelled);
      const others = stops
        .filter((s) => s !== stop)
        .flatMap((s) => {
          const first = upcoming(s, now).find((d) => !d.cancelled);
          return first ? [`${s.name}: ${whereTo(first, s.kind)} ${inMinutes(first, now)}`] : [];
        })
        .slice(0, 2);
      if (!next) return say(`Nothing is due from ${stop.name} soon.`, others);
      return say(`${stop.name} ${inMinutes(next, now)}`, [...coming.slice(0, 3).map((d) => lineFor(d, now, stop.kind === 'bus')), ...others]);
    },
  };
}

function vehicleText(v: RouteVehicle, now: number): string {
  const place = v.nextStop ? `${v.nextStopAt != null ? `${Math.max(0, Math.round((v.nextStopAt - now) / 60_000))} min from` : 'heading for'} ${v.nextStop}` : v.lastStop ? `at ${v.lastStop}` : 'on its way';
  const late = v.delayMin ? `, ${Math.abs(v.delayMin)} min ${v.delayMin > 0 ? 'late' : 'early'}` : '';
  return `to ${v.to}, ${place}${late}`;
}

/** "Where's the 380". */
export function routeLookup(code: string): Lookup {
  return {
    name: `where the ${code} is`,
    run: async () => {
      const result = await askTransTrack<RouteAnswer>(`route/${encodeURIComponent(code)}`);
      const problem = trouble(result);
      if (problem) return problem;
      const route = result.answer?.route;
      if (!route) return null;
      const opens = [{ label: 'Open in TransTrack', url: route.link }];
      const { vehicles } = route;
      if (vehicles.length === 0) return { ...say(`No ${route.name} should be running right now.`), opens };
      const now = Date.now();
      return {
        say: `${vehicles.length === 1 ? 'One' : vehicles.length} ${route.name} ${vehicles.length === 1 ? 'bus is' : 'buses are'} out: ${vehicleText(vehicles[0], now)}`,
        lines: [
          ...vehicles.slice(1, 5).map((v) => vehicleText(v, now)),
          ...(vehicles.length > 5 ? [`And ${vehicles.length - 5} more on the route.`] : []),
          ...(vehicles.some((v) => v.live) ? [] : ['Placed by the timetable, not tracked.']),
        ],
        keep: null,
        opens,
      };
    },
  };
}
