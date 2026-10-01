import { Image } from 'expo-image';
import { Trophy } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { PageId } from '@/consts/pages';
import type { RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { SETTLE_DELAY } from '@/root/settleDelay';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import {
  fetchScoreboard,
  fetchTeamGames,
  fetchTeams,
  LEAGUES,
  pickGames,
  type Game,
  type League,
  type Team,
} from '@/root/widgets/sports/api';
import { ChipScroll } from '@/ui/ChipScroll';
import { PressableSurface } from '@/ui/Surface';
import { formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';

interface SportsData {
  league?: string;
  /** Follow one team (its results and fixtures) instead of the whole round. */
  team?: Team | null;
  games?: Game[];
  checkedAt?: number;
}

/** Something's live: follow the score closely. */
const LIVE_MS = 30_000;
/** Nothing live: check now and then. */
const IDLE_MS = 5 * 60_000;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const leagueOf = (data: SportsData): League => LEAGUES.find((l) => l.key === data.league) ?? LEAGUES[0];

/**
 * Sports: a league's live games, results and what's next - or just your team's.
 * Live scores refresh every 30 s while Root is showing.
 */
function SportsBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as SportsData;
  const league = leagueOf(data);
  const colors = useColors();
  const fonts = useFontFamily();
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  const appActive = useAppActive();
  const [error, setError] = useState<string | null>(null);
  const updateRef = useRef(update);
  const dataRef = useRef(data);
  useEffect(() => {
    updateRef.current = update;
    dataRef.current = data;
  });

  const games = data.games ?? [];
  const live = games.some((g) => g.state === 'in');
  const teamId = data.team?.id ?? null;
  const interval = live ? LIVE_MS : IDLE_MS;

  useEffect(() => {
    if (!(appActive && (onRoot || fullscreen))) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const next = teamId ? await fetchTeamGames(league, teamId) : await fetchScoreboard(league);
        if (cancelled) return;
        setError(null);
        updateRef.current({ games: next, checkedAt: Date.now() });
      } catch {
        if (!cancelled) setError('Couldn’t reach scores');
      }
    };
    const fresh = dataRef.current.checkedAt && Date.now() - dataRef.current.checkedAt < interval;
    // A beat after landing, so the cards' first fetches don't all fire in the settle frame.
    const first = fresh ? null : setTimeout(() => void refresh(), SETTLE_DELAY.sports);
    const id = setInterval(refresh, interval);
    return () => {
      cancelled = true;
      if (first) clearTimeout(first);
      clearInterval(id);
    };
  }, [league, teamId, interval, appActive, onRoot, fullscreen]);

  const shown = pickGames(games, expanded || fullscreen ? 10 : 2);

  return (
    <View style={styles.gap}>
      <View style={styles.top}>
        <View style={styles.headerCol}>{header}</View>
        {live ? (
          <View style={[styles.livePill, { backgroundColor: colors.danger }]}>
            <Text style={[styles.liveText, { fontFamily: fonts.bold }]}>LIVE</Text>
          </View>
        ) : null}
      </View>
      <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.medium }]}>
        {data.team ? `${data.team.name} · ${league.name}` : league.name}
      </Text>
      {games.length === 0 && !error ? <ActivityIndicator color={colors.textFaint} /> : null}
      {shown.map((game) => (
        <GameRow key={game.id} game={game} teamId={teamId} />
      ))}
      {error ? <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null}
      {expanded || fullscreen ? (
        <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>Scores via ESPN</Text>
      ) : null}
    </View>
  );
}

function when(game: Game): string {
  if (game.state !== 'pre') return game.detail;
  const d = new Date(game.date);
  const today = new Date();
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86_400_000);
  const day = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days < 7 ? DAY_NAMES[d.getDay()] : `${d.getDate()}/${d.getMonth() + 1}`;
  return `${day} ${formatClock(d.getTime())}`;
}

/** Away vs home with logos; scores once it's started; live in red, your team in bold. */
function GameRow({ game, teamId }: { game: Game; teamId: string | null }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const started = game.state !== 'pre';
  const statusColor = game.state === 'in' ? colors.danger : colors.textFaint;
  return (
    <View style={[styles.game, { borderTopColor: colors.border }]}>
      <View style={styles.sides}>
        {[game.away, game.home].map((side) => {
          const mine = side.id === teamId;
          const faded = game.state === 'post' && !side.winner && (game.away.winner || game.home.winner);
          return (
            <View key={side.home ? 'h' : 'a'} style={styles.side}>
              {side.logo ? (
                <Image source={{ uri: side.logo }} style={styles.logo} contentFit="contain" cachePolicy="memory-disk" transition={0} />
              ) : (
                <View style={styles.logo} />
              )}
              <Text
                style={[styles.team, { color: faded ? colors.textMuted : colors.text, fontFamily: mine ? fonts.heavy : fonts.medium }]}
                numberOfLines={1}
              >
                {side.name}
              </Text>
              {started ? (
                <Text style={[styles.score, { color: faded ? colors.textMuted : colors.text, fontFamily: fonts.bold }]}>{side.score ?? '–'}</Text>
              ) : null}
            </View>
          );
        })}
      </View>
      <Text style={[styles.status, { color: statusColor, fontFamily: fonts.semibold }]} numberOfLines={2}>
        {when(game)}
      </Text>
    </View>
  );
}

/** League chips, and a team to follow (or the whole round). */
function SportsSettings({ card, update, expanded }: WidgetSettingsProps) {
  const data = card.data as SportsData;
  const league = leagueOf(data);
  const colors = useColors();
  const fonts = useFontFamily();
  const [teams, setTeams] = useState<Team[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchTeams(league)
      .then((list) => !cancelled && setTeams(list))
      .catch(() => !cancelled && setTeams([]));
    return () => {
      cancelled = true;
    };
  }, [league]);

  return (
    <>
      <ChipScroll contentContainerStyle={styles.chips}>
        {LEAGUES.map((l) => {
          const selected = l.key === league.key;
          return (
            <PressableSurface
              key={l.key}
              material={selected ? 'accent' : 'inset'}
              radius={16}
              style={styles.chip}
              onPress={() => {
                haptics.tick();
                update({ league: l.key, team: null, games: undefined, checkedAt: undefined });
              }}
            >
              <Text style={[styles.chipLabel, { color: selected ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{l.name}</Text>
            </PressableSurface>
          );
        })}
      </ChipScroll>
      <SettingRow label={data.team ? `Following ${data.team.name}` : 'Whole round'}>
        {data.team ? (
          <SmallButton onPress={() => update({ team: null, games: undefined, checkedAt: undefined })}>
            <Text style={[styles.chipLabel, { color: colors.text, fontFamily: fonts.medium }]}>All games</Text>
          </SmallButton>
        ) : null}
      </SettingRow>
      {teams === null ? (
        <ActivityIndicator color={colors.textFaint} />
      ) : (
        <View style={styles.teams}>
          {(expanded ? teams : teams.slice(0, 12)).map((team) => {
            const selected = team.id === data.team?.id;
            return (
              <Pressable
                key={team.id}
                onPress={() => {
                  haptics.tick();
                  update({ team, games: undefined, checkedAt: undefined });
                }}
                style={[styles.teamChoice, selected && { backgroundColor: colors.accent }]}
              >
                {team.logo ? <Image source={{ uri: team.logo }} style={styles.logo} contentFit="contain" transition={0} /> : null}
                <Text style={[styles.teamChoiceText, { color: selected ? colors.accentInk : colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
                  {team.short}
                </Text>
              </Pressable>
            );
          })}
          {!expanded && teams.length > 12 ? (
            <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>Open settings out (⤢) for every team.</Text>
          ) : null}
        </View>
      )}
    </>
  );
}

export const sportsWidget: WidgetDefinition = {
  polls: true,
  type: 'sports',
  name: 'Sports',
  Icon: Trophy,
  title: (card: RootCard) => (card.data as SportsData).team?.short ?? 'Sports',
  Body: SportsBody,
  Settings: SportsSettings,
  summary: (card: RootCard) => {
    const data = card.data as SportsData;
    const game = pickGames(data.games ?? [], 1)[0];
    if (!game) return leagueOf(data).name;
    const score = game.state === 'pre' ? 'v' : `${game.away.score ?? '–'}–${game.home.score ?? '–'}`;
    return `${game.away.short} ${score} ${game.home.short} · ${when(game)}`;
  },
};

const styles = StyleSheet.create({
  gap: {
    gap: 10,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerCol: {
    flex: 1,
  },
  livePill: {
    paddingHorizontal: 8,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
  },
  liveText: {
    color: '#FFFFFF',
    fontSize: 11,
    letterSpacing: 0.6,
  },
  sub: {
    fontSize: 12.5,
    marginTop: -6,
  },
  game: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sides: {
    flex: 1,
    gap: 6,
  },
  side: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logo: {
    width: 20,
    height: 20,
  },
  team: {
    flex: 1,
    fontSize: 15,
  },
  score: {
    fontSize: 17,
    fontVariant: ['tabular-nums'],
    minWidth: 22,
    textAlign: 'right',
  },
  status: {
    width: 76,
    fontSize: 12,
    textAlign: 'right',
  },
  note: {
    fontSize: 11,
  },
  chips: {
    gap: 8,
    paddingVertical: 6,
  },
  chip: {
    height: 32,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  chipLabel: {
    fontSize: 13,
  },
  teams: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 6,
  },
  teamChoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
  },
  teamChoiceText: {
    fontSize: 13,
    maxWidth: 90,
  },
});
