/**
 * Scores and fixtures from ESPN's public site API - keyless. Only the league
 * (and your team, if you pick one) is requested.
 */

const API = 'https://site.api.espn.com/apis/site/v2/sports';

export interface League {
  key: string;
  /** ESPN path: sport/league. */
  path: string;
  name: string;
}

export const LEAGUES: League[] = [
  { key: 'epl', path: 'soccer/eng.1', name: 'Premier League' },
  { key: 'laliga', path: 'soccer/esp.1', name: 'LaLiga' },
  { key: 'seriea', path: 'soccer/ita.1', name: 'Serie A' },
  { key: 'bundesliga', path: 'soccer/ger.1', name: 'Bundesliga' },
  { key: 'ucl', path: 'soccer/uefa.champions', name: 'Champions League' },
  { key: 'mls', path: 'soccer/usa.1', name: 'MLS' },
  { key: 'nba', path: 'basketball/nba', name: 'NBA' },
  { key: 'nfl', path: 'football/nfl', name: 'NFL' },
  { key: 'mlb', path: 'baseball/mlb', name: 'MLB' },
  { key: 'nhl', path: 'hockey/nhl', name: 'NHL' },
  { key: 'afl', path: 'australian-football/afl', name: 'AFL' },
];

export interface Side {
  id: string;
  name: string;
  short: string;
  logo: string | null;
  score: string | null;
  home: boolean;
  winner: boolean;
}

export interface Game {
  id: string;
  /** ISO start time. */
  date: string;
  state: 'pre' | 'in' | 'post';
  /** "FT", "72'", "Q3 4:12", "Sat 3:00 PM"… */
  detail: string;
  home: Side;
  away: Side;
}

export interface Team {
  id: string;
  name: string;
  short: string;
  logo: string | null;
}

type RawCompetitor = {
  homeAway?: string;
  winner?: boolean;
  score?: string | { displayValue?: string; value?: number };
  team?: { id?: string; displayName?: string; shortDisplayName?: string; abbreviation?: string; logo?: string; logos?: { href?: string }[] };
};
type RawEvent = {
  id: string;
  date: string;
  status?: { type?: { state?: string; shortDetail?: string } };
  competitions?: { status?: { type?: { state?: string; shortDetail?: string } }; competitors?: RawCompetitor[] }[];
};

function toSide(c: RawCompetitor | undefined, home: boolean): Side {
  const score = typeof c?.score === 'string' ? c.score : (c?.score?.displayValue ?? null);
  return {
    id: c?.team?.id ?? '',
    name: c?.team?.displayName ?? '-',
    short: c?.team?.abbreviation ?? c?.team?.shortDisplayName ?? '-',
    logo: c?.team?.logo ?? c?.team?.logos?.[0]?.href ?? null,
    score: score ?? null,
    home,
    winner: !!c?.winner,
  };
}

function toGame(e: RawEvent): Game {
  const comp = e.competitions?.[0];
  const status = e.status?.type ?? comp?.status?.type;
  const competitors = comp?.competitors ?? [];
  const state = status?.state === 'in' || status?.state === 'post' ? status.state : 'pre';
  return {
    id: e.id,
    date: e.date,
    state,
    detail: status?.shortDetail ?? '',
    home: toSide(competitors.find((c) => c.homeAway === 'home') ?? competitors[0], true),
    away: toSide(competitors.find((c) => c.homeAway === 'away') ?? competitors[1], false),
  };
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Sports failed (${res.status})`);
  return (await res.json()) as T;
}

/** The league's current round / week, live games included. */
export async function fetchScoreboard(league: League): Promise<Game[]> {
  const json = await getJson<{ events?: RawEvent[] }>(`${API}/${league.path}/scoreboard`);
  return (json.events ?? []).map(toGame);
}

/** One team: its recent results and upcoming fixtures, merged with any live game on the scoreboard. */
export async function fetchTeamGames(league: League, teamId: string): Promise<Game[]> {
  const [results, fixtures, board] = await Promise.all([
    getJson<{ events?: RawEvent[] }>(`${API}/${league.path}/teams/${teamId}/schedule`).catch(() => ({ events: [] })),
    getJson<{ events?: RawEvent[] }>(`${API}/${league.path}/teams/${teamId}/schedule?fixture=true`).catch(() => ({ events: [] })),
    fetchScoreboard(league).catch(() => [] as Game[]),
  ]);
  const byId = new Map<string, Game>();
  for (const e of [...(results.events ?? []), ...(fixtures.events ?? [])]) byId.set(e.id, toGame(e));
  // The scoreboard has the live state - it wins for games on it.
  for (const g of board) if (g.home.id === teamId || g.away.id === teamId) byId.set(g.id, g);
  return [...byId.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export async function fetchTeams(league: League): Promise<Team[]> {
  const json = await getJson<{
    sports?: { leagues?: { teams?: { team: { id: string; displayName: string; abbreviation?: string; logos?: { href?: string }[] } }[] }[] }[];
  }>(`${API}/${league.path}/teams`);
  return (json.sports?.[0]?.leagues?.[0]?.teams ?? [])
    .map(({ team }) => ({
      id: team.id,
      name: team.displayName,
      short: team.abbreviation ?? team.displayName,
      logo: team.logos?.[0]?.href ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * What to show, most relevant first: live games, then the next ones up, then
 * the latest results. With a team, around its "now": last result + what's next.
 */
export function pickGames(games: Game[], limit: number): Game[] {
  const live = games.filter((g) => g.state === 'in');
  const upcoming = games.filter((g) => g.state === 'pre').sort((a, b) => a.date.localeCompare(b.date));
  const done = games.filter((g) => g.state === 'post').sort((a, b) => b.date.localeCompare(a.date));
  return [...live, ...done.slice(0, 1), ...upcoming, ...done.slice(1)].slice(0, limit);
}
