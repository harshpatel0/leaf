import { ExternalLink, TrainFront } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { PageId } from '@/consts/pages';
import type { RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow, useNowEvery } from '@/hooks/useNow';
import { openTransTrack } from '@/native/transtrack';
import { Chip, ChipRow, SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { TEXT_TICK_MS, type TransTrackData } from '@/root/widgets/transtrack/data';
import { LeaveRow } from '@/root/widgets/transtrack/LeaveRow';
import { TransTrackPinned } from '@/root/widgets/transtrack/Pinned';
import { AlertLines } from '@/root/widgets/transtrack/StopNotes';
import { StopRows } from '@/root/widgets/transtrack/StopRows';
import { PROBLEM_TEXT, type FeedProblem } from '@/transtrack/ask';
import { currentLeave, currentRides, inMinutes, journeyFor, journeyLink, journeySettingsLink, LEAVE_LINK, nearestStop, nextFrom, SETTINGS_LINK, whereTo } from '@/transtrack/describe';
import { RideSign } from '@/transtrack/RideSign';
import { toggleRideStops, useRideView } from '@/transtrack/rideView';
import type { Journey, JourneysAnswer } from '@/transtrack/feed';
import { useTransTrackStore, useTransTrackWatch } from '@/transtrack/store';
import { ChipScroll } from '@/ui/ChipScroll';
import { PressableSurface } from '@/ui/Surface';
import { formatAgo } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';

/** Departures shown per stop, collapsed and open. */
const COLLAPSED_ROWS = 2;
const EXPANDED_ROWS = 4;
/** With no answer for this long, say how old what's shown is. */
const QUIET_MS = 2 * 60_000;

/**
 * Your journeys in the TransTrack app, with what's leaving next. TransTrack does the working out and shares it with Leaf
 * (src/transtrack); collapsed, the card shows the stop nearest to you, open, the whole journey. Everything is changed in TransTrack.
 */
function TransTrackBody({ card, update, expanded, fullscreen, narrow, header }: WidgetBodyProps) {
  const data = card.data as TransTrackData;
  const colors = useColors();
  const fonts = useFontFamily();
  const onRoot = useUiStore((s) => s.settledPage === PageId.Root);
  const active = useAppActive() && (onRoot || fullscreen);
  const minute = useNow();
  const now = Math.max(useNowEvery(active, TEXT_TICK_MS), minute);
  const answer = useTransTrackStore((s) => s.answer);
  const readAt = useTransTrackStore((s) => s.readAt);
  const problem = useTransTrackStore((s) => s.problem);
  const followed = useRideView((s) => s.open);
  useTransTrackWatch(active);

  const open = expanded || fullscreen;
  const journey = journeyFor(answer, data.journey);
  if (!answer || !journey) return <Nothing header={header} problem={problem} asked={answer !== null || problem !== null} />;

  const rides = currentRides(answer, now);
  const nearest = nearestStop(journey.stops);
  const shown = open ? journey.stops : nearest ? [nearest] : [];
  const hidden = journey.stops.length - shown.length;
  // Alerts sit under the stop they're for; an older TransTrack only says the journey's.
  const placed = new Set(journey.stops.flatMap((stop) => stop.alerts.map((alert) => alert.title)));
  const otherAlerts = journey.alerts.filter((alert) => !placed.has(alert.title));
  const noAlerts = placed.size === 0 && otherAlerts.length === 0;
  const quiet = problem !== null && now - readAt > QUIET_MS;
  return (
    <View style={styles.gap}>
      {header}
      <Journeys answer={answer} current={journey.id} update={update} />
      {/* A ride has its own card on Root (RideCards); full screen covers that. */}
      {fullscreen ? rides.map((ride) => <RideSign key={ride.id} ride={ride} open={followed === ride.id} onFollow={() => toggleRideStops(ride.id)} />) : null}
      {currentLeave(answer, now).map((alert) => (
        <LeaveRow key={alert.id} alert={alert} now={now} />
      ))}
      {answer.status === 'no_timetable' ? <Note text="TransTrack hasn’t downloaded the timetable yet. Open it to get it." /> : null}
      {quiet && problem ? <Note text={`${PROBLEM_TEXT[problem]} This is from ${formatAgo(readAt, now)}.`} /> : null}
      {journey.stops.length === 0 ? <Note text="This journey has no stops yet. Add one in TransTrack." /> : null}
      {shown.map((stop) => (
        <StopRows key={stop.id} stop={stop} lines={answer.lines} limit={open ? EXPANDED_ROWS : COLLAPSED_ROWS} now={now} narrow={narrow} open={open} riding={rides.length > 0} />
      ))}
      {hidden > 0 ? <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.medium }]}>{`+${hidden} more`}</Text> : null}
      {open ? <AlertLines alerts={otherAlerts} /> : null}
      {open && noAlerts && answer.alertsAt !== null ? (
        <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.medium }]}>{`No service alerts, checked ${formatAgo(answer.alertsAt, now)}`}</Text>
      ) : null}
      {open ? <OpenButton label="Open in TransTrack" link={journeyLink(journey.id)} /> : null}
    </View>
  );
}

/** Your journeys side by side, when there's more than one, to look at another. */
function Journeys({ answer, current, update }: { answer: JourneysAnswer; current: string } & Pick<WidgetBodyProps, 'update'>) {
  if (answer.journeys.length < 2) return null;
  return (
    <ChipScroll contentContainerStyle={styles.journeys}>
      <JourneyChips journeys={answer.journeys} current={current} update={update} />
    </ChipScroll>
  );
}

function JourneyChips({ journeys, current, update }: { journeys: Journey[]; current?: string } & Pick<WidgetBodyProps, 'update'>) {
  return journeys.map((j) => (
    // What was pinned was a stop of the other one.
    <Chip key={j.id} label={j.name} selected={j.id === current} onPress={() => j.id !== current && update({ journey: j.id, pin: undefined, pinFor: undefined })} />
  ));
}

/** No journeys to show: TransTrack isn't there or can't answer, there are none yet, or it hasn't been asked. */
function Nothing({ header, problem, asked }: { header: React.ReactNode; problem: FeedProblem | null; asked: boolean }) {
  // Nothing to open when it isn't installed.
  const canOpen = asked && problem !== 'missing' && problem !== 'newer';
  return (
    <View style={styles.gap}>
      {header}
      <Note text={problem ? PROBLEM_TEXT[problem] : asked ? 'No journeys yet. Add one in TransTrack and it shows up here.' : 'Asking TransTrack…'} />
      {canOpen ? <OpenButton label="Open TransTrack" link={null} /> : null}
    </View>
  );
}

function Note({ text }: { text: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>{text}</Text>;
}

function OpenButton({ label, link }: { label: string; link: string | null }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <PressableSurface
      material="inset"
      radius={16}
      style={styles.button}
      onPress={() => {
        haptics.step();
        openTransTrack(link);
      }}
    >
      <ExternalLink size={15} color={colors.accentText} />
      <Text style={[styles.buttonText, { color: colors.accentText, fontFamily: fonts.bold }]}>{label}</Text>
    </PressableSurface>
  );
}

function TransTrackSettings({ card, update }: WidgetSettingsProps) {
  const answer = useTransTrackStore((s) => s.answer);
  const colors = useColors();
  const fonts = useFontFamily();
  const journeys = answer?.journeys ?? [];
  const current = journeyFor(answer, (card.data as TransTrackData).journey);
  const links = [
    { label: 'Stops and where you get off', link: current ? journeySettingsLink(current.id) : null },
    { label: 'Leave alerts', link: LEAVE_LINK },
    { label: 'Everything else', link: SETTINGS_LINK },
  ];
  return (
    <>
      {journeys.length > 1 ? (
        <ChipRow label="Journey">
          <JourneyChips journeys={journeys} current={current?.id} update={update} />
        </ChipRow>
      ) : null}
      <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>These are set in TransTrack:</Text>
      {links.map(({ label, link }) => (
        <SettingRow key={label} label={label}>
          <SmallButton onPress={() => openTransTrack(link)}>
            <ExternalLink size={15} color={colors.text} />
          </SmallButton>
        </SettingRow>
      ))}
    </>
  );
}

function summary(card: RootCard): string {
  const { answer, problem } = useTransTrackStore.getState();
  const journey = journeyFor(answer, (card.data as TransTrackData).journey);
  const stop = journey ? nearestStop(journey.stops) : null;
  if (!stop) return problem === 'missing' ? 'TransTrack isn’t installed' : 'Your journeys from TransTrack';
  const now = Date.now();
  const next = nextFrom(stop, now);
  return next ? `${stop.name} ${whereTo(next, stop.kind)} ${inMinutes(next, now)}` : `${stop.name}, nothing leaving soon`;
}

export const transTrackWidget: WidgetDefinition = {
  polls: true,
  half: true,
  type: 'transtrack',
  name: 'TransTrack',
  Icon: TrainFront,
  title: (card) => journeyFor(useTransTrackStore.getState().answer, (card.data as TransTrackData).journey)?.name ?? 'TransTrack',
  Body: TransTrackBody,
  Settings: TransTrackSettings,
  Pinned: TransTrackPinned,
  summary,
};

const styles = StyleSheet.create({
  gap: { gap: 10 },
  journeys: { gap: 8 },
  note: { fontSize: 14 },
  more: { fontSize: 12 },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 14 },
  buttonText: { fontSize: 12 },
});
