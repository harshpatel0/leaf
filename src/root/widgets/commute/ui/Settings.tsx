import { BusFront, ChevronDown, ChevronUp, Eye, Pencil, Plus, TrainFront, X } from 'lucide-react-native';
import { useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { newId } from '@/utils/newId';
import { useUiStore } from '@/data/uiStore';
import { askForLocation, hasLocationPermission } from '@/location/locationStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { Chip, ChipRow, SettingRow, SmallButton, TextSetting } from '@/root/settingsParts';
import { scheduleSummary } from '@/root/widgets/commute/schedule';
import type { WidgetSettingsProps } from '@/root/types';
import { BUS_LIVE_SOURCE_ENABLED } from '@/root/widgets/commute/busLive';
import { NEAR_RADII_M, POLL_MODES, usePollingStore, type PollMode } from '@/root/widgets/commute/pollingStore';
import { targetLabel } from '@/root/widgets/commute/ride';
import { activeGroupOf, ensureTimetable, groupOf, orderedStops, loadBusStops, busRealtimeOn, setBusRealtime, stopTitle, useCommuteStore, type CommuteData, type CommuteGroup, type CommuteStop, type AlertTarget, type TrainStop } from '@/root/widgets/commute/store';
import { lineStations, stationLabel, TRAIN_LINES } from '@/root/widgets/commute/trains';
import { haptics } from '@/utils/haptics';
import { SPATIAL_DATA_CREDIT, agoLong, watchedStop } from '@/root/widgets/commute/ui/shared';
import { BusLiveStatus } from '@/root/widgets/commute/ui/StopBlock';
import { ScheduleSettings } from '@/root/widgets/commute/ui/ScheduleSettings';
import { StopSetting, TrainPicker, BusPicker } from '@/root/widgets/commute/ui/StopSettings';
import { LeaveSettings } from '@/root/widgets/commute/ui/LeaveSettings';
import { styles } from '@/root/widgets/commute/ui/styles';

type SectionId = 'stops' | 'display' | 'data' | 'leave' | 'schedule' | 'stopalert';

/** A settings section: a header row with a one-line summary; tap to open (one at a time) - keeps the long list short. */
function Section({ title, summary, open, onToggle, children }: { title: string; summary: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={[styles.section, { borderTopColor: colors.border }]}>
      <Pressable style={styles.sectionHead} onPress={onToggle} hitSlop={4}>
        <View style={styles.sectionTitles}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>{title}</Text>
          {!open ? (
            <Text style={[styles.sectionSummary, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
              {summary}
            </Text>
          ) : null}
        </View>
        {open ? <ChevronUp size={18} color={colors.textMuted} /> : <ChevronDown size={18} color={colors.textMuted} />}
      </Pressable>
      {open ? <View style={styles.sectionBody}>{children}</View> : null}
    </View>
  );
}

export function CommuteSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as CommuteData;
  const stops = data.stops ?? [];
  const colors = useColors();
  const fonts = useFontFamily();
  const [adding, setAdding] = useState<'train' | 'bus' | null>(null);
  const [section, setSection] = useState<SectionId | null>('stops');
  const stopBeeps = useUiStore((s) => s.stopBeeps);
  const toggle = (id: SectionId) => setSection((now) => (now === id ? null : id));
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  const groups = data.groups ?? [];
  const watch = watchedStop(data);
  const timetable = useCommuteStore((s) => s.timetable);
  const polling = usePollingStore();
  const clock = useNow();

  const setStops = (next: CommuteStop[]) => {
    update({ stops: next });
    // After the store has the new list (it's read from there).
    setTimeout(() => void ensureTimetable(), 0);
  };
  const add = (stop: CommuteStop) => {
    haptics.step();
    // Into the group being shown, so adding while looking at "From work" puts it there.
    setStops([...stops, groups.length > 0 ? { ...stop, group: activeGroupOf(data)?.id } : stop]);
    setAdding(null);
  };
  /** Where each stop's row and each group's block sit in the list (for working out where a dragged stop was dropped). Rows are relative to their group. */
  const rowBox = useRef<Record<string, { y: number; h: number }>>({});
  const groupBox = useRef<Record<string, { y: number; h: number }>>({});
  /** The stops with one taken out and put into `groupId` as its `index`th (the list order is the order shown within a group). */
  const placeStop = (id: string, groupId: string | undefined, index: number): CommuteStop[] => {
    const stop = stops.find((s) => s.id === id);
    if (!stop) return stops;
    const rest = stops.filter((s) => s.id !== id);
    const mates = rest.filter((s) => (groups.length ? groupOf(data, s)?.id === groupId : true));
    const moved = groups.length ? { ...stop, group: groupId } : stop;
    const before = mates[index];
    const at = before ? rest.indexOf(before) : mates.length > 0 ? rest.indexOf(mates[mates.length - 1]) + 1 : rest.length;
    return [...rest.slice(0, at), moved, ...rest.slice(at)];
  };
  /** Moves a stop one place up or down in its group; past the top or bottom it crosses into the group above or below. */
  const moveStop = (id: string, by: -1 | 1) => {
    const stop = stops.find((s) => s.id === id);
    if (!stop) return;
    const own = groupOf(data, stop)?.id;
    const mates = stops.filter((s) => (groups.length ? groupOf(data, s)?.id === own : true));
    const at = mates.findIndex((s) => s.id === id);
    const other = mates[at + by];
    if (other) {
      haptics.step();
      const next = [...stops];
      const a = next.findIndex((s) => s.id === id);
      const b = next.findIndex((s) => s.id === other.id);
      [next[a], next[b]] = [next[b], next[a]];
      setStops(next);
      return;
    }
    const target = groups[groups.findIndex((g) => g.id === own) + by];
    if (!groups.length || !target) return;
    haptics.step();
    const into = stops.filter((s) => groupOf(data, s)?.id === target.id);
    setStops(placeStop(id, target.id, by < 0 ? into.length : 0));
  };
  /** A stop dragged `dy` px from where it was: dropped into whichever group, and between whichever stops, it landed on. */
  const dropStop = (id: string, dy: number) => {
    const stop = stops.find((s) => s.id === id);
    const row = rowBox.current[id];
    if (!stop || !row) return;
    const own = groups.length ? groupOf(data, stop)?.id : undefined;
    const center = (own ? (groupBox.current[own]?.y ?? 0) : 0) + row.y + row.h / 2 + dy;
    let target = own;
    if (groups.length) {
      let nearest = Infinity;
      for (const g of groups) {
        const box = groupBox.current[g.id];
        if (!box) continue;
        const gap = center < box.y ? box.y - center : center > box.y + box.h ? center - (box.y + box.h) : 0;
        if (gap < nearest) {
          nearest = gap;
          target = g.id;
        }
      }
    }
    const base = target ? (groupBox.current[target]?.y ?? 0) : 0;
    const others = stops.filter((s) => s.id !== id && (groups.length ? groupOf(data, s)?.id === target : true));
    const index = others.filter((s) => {
      const box = rowBox.current[s.id];
      return box ? base + box.y + box.h / 2 < center : false;
    }).length;
    const wasAt = stops.filter((s) => (groups.length ? groupOf(data, s)?.id === own : true)).findIndex((s) => s.id === id);
    if (target === own && index === wasAt) return;
    haptics.step();
    setStops(placeStop(id, target, index));
  };
  const setGroups = (next: CommuteGroup[], patch: Record<string, unknown> = {}) => update({ groups: next.length ? next : undefined, ...patch });
  const newGroup = (): CommuteGroup => ({ id: newId(), name: `Group ${groups.length + 1}` });
  /** The first time: two groups, with everything so far in the first. */
  const startGroups = () => {
    haptics.step();
    const first = { id: newId(), name: 'Group 1' };
    const second = { id: newId(), name: 'Group 2' };
    update({ groups: [first, second], activeGroup: first.id, stops: stops.map((s) => ({ ...s, group: first.id })) });
  };
  const moveGroup = (id: string, by: -1 | 1) => {
    const at = groups.findIndex((g) => g.id === id);
    if (at + by < 0 || at + by >= groups.length) return;
    haptics.step();
    const next = [...groups];
    [next[at], next[at + by]] = [next[at + by], next[at]];
    setGroups(next);
  };
  const removeGroup = (id: string) => {
    haptics.step();
    const next = groups.filter((g) => g.id !== id);
    // Its stops go to the first group left (or stay in a plain list once no groups remain).
    setGroups(next, { activeGroup: next[0]?.id ?? null });
    setEditingGroup(null);
  };
  const stopRow = (stop: CommuteStop, list: CommuteStop[]) => (
    <StopSetting
      key={stop.id}
      stop={stop}
      groups={groups}
      groupId={groupOf(data, stop)?.id}
      // At the very top or bottom of the card the arrows have nowhere to go; between groups they cross over.
      first={list[0]?.id === stop.id && (groups.length === 0 || groupOf(data, stop)?.id === groups[0]?.id)}
      last={list[list.length - 1]?.id === stop.id && (groups.length === 0 || groupOf(data, stop)?.id === groups[groups.length - 1]?.id)}
      onMove={(by) => moveStop(stop.id, by)}
      onDrop={(dy) => dropStop(stop.id, dy)}
      onBox={(y, h) => {
        rowBox.current[stop.id] = { y, h };
      }}
      onChange={(next) => setStops(stops.map((s) => (s.id === stop.id ? next : s)))}
      onRemove={() => setStops(stops.filter((s) => s.id !== stop.id))}
    />
  );
  const mapSummary = data.map === false ? 'Map off' : `Map on · ${data.mapLayout === 'each' ? 'under each stop' : data.nearest ? 'carousel, starts nearest' : 'carousel'}`;
  const realtime = busRealtimeOn(data);

  return (
    <>
      <Section
        title="Stops"
        summary={stops.length === 0 ? 'None yet' : `${stops.length} ${stops.length === 1 ? 'stop' : 'stops'}${groups.length ? ` · ${groups.length} groups` : ''}`}
        open={section === 'stops'}
        onToggle={() => toggle('stops')}
      >
        {groups.length === 0 ? stops.map((stop) => stopRow(stop, stops)) : null}
        {groups.map((group, gi) => {
          const members = stops.filter((s) => groupOf(data, s)?.id === group.id);
          const editing = editingGroup === group.id;
          return (
            <View
              key={group.id}
              onLayout={(e) => {
                groupBox.current[group.id] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height };
              }}
            >
              <SettingRow label={`${group.name} · ${members.length}`}>
                <SmallButton disabled={gi === 0} onPress={() => moveGroup(group.id, -1)}>
                  <ChevronUp size={16} color={colors.text} />
                </SmallButton>
                <SmallButton disabled={gi === groups.length - 1} onPress={() => moveGroup(group.id, 1)}>
                  <ChevronDown size={16} color={colors.text} />
                </SmallButton>
                <SmallButton selected={editing} onPress={() => setEditingGroup(editing ? null : group.id)}>
                  <Pencil size={15} color={editing ? colors.accentInk : colors.text} />
                </SmallButton>
              </SettingRow>
              {editing ? (
                <>
                  <TextSetting label="Name" value={group.name} placeholder="To work, From work…" onSave={(name) => setGroups(groups.map((g) => (g.id === group.id ? { ...g, name: name || g.name } : g)))} />
                  <SettingRow label="Delete this group">
                    <SmallButton onPress={() => removeGroup(group.id)}>
                      <X size={16} color={colors.text} />
                    </SmallButton>
                  </SettingRow>
                </>
              ) : null}
              {members.map((stop) => stopRow(stop, members))}
            </View>
          );
        })}
        <SettingRow label="Add">
          <SmallButton selected={adding === 'train'} onPress={() => setAdding(adding === 'train' ? null : 'train')}>
            <View style={styles.buttonRow}>
              <TrainFront size={15} color={adding === 'train' ? colors.accentInk : colors.text} />
              <Text style={[styles.buttonLabel, { color: adding === 'train' ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>Train</Text>
            </View>
          </SmallButton>
          <SmallButton selected={adding === 'bus'} onPress={() => setAdding(adding === 'bus' ? null : 'bus')}>
            <View style={styles.buttonRow}>
              <BusFront size={15} color={adding === 'bus' ? colors.accentInk : colors.text} />
              <Text style={[styles.buttonLabel, { color: adding === 'bus' ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>Bus</Text>
            </View>
          </SmallButton>
          <SmallButton onPress={groups.length === 0 ? startGroups : () => setGroups([...groups, newGroup()])}>
            <View style={styles.buttonRow}>
              <Plus size={15} color={colors.text} />
              <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>{groups.length === 0 ? 'Groups' : 'Group'}</Text>
            </View>
          </SmallButton>
        </SettingRow>
        {adding === 'train' ? <TrainPicker onPick={add} /> : null}
        {adding === 'bus' ? <BusPicker onPick={add} /> : null}
        {groups.length === 0 && stops.length > 0 ? (
          <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>Groups split a card into tabs, like “To work” and “From work”.</Text>
        ) : null}
      </Section>

      {stops.length > 0 ? (
        <>
          <Section title="Map" summary={mapSummary} open={section === 'display'} onToggle={() => toggle('display')}>
            <SettingRow label="Show the map">
              <SmallButton selected={data.map !== false} onPress={() => update({ map: data.map === false })}>
                <Text style={[styles.buttonLabel, { color: data.map !== false ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                  {data.map !== false ? 'On' : 'Off'}
                </Text>
              </SmallButton>
            </SettingRow>
            {data.map !== false && stops.length > 1 ? (
              <ChipRow label="Layout">
                <Chip label="Carousel" selected={data.mapLayout !== 'each'} onPress={() => update({ mapLayout: 'carousel' })} />
                <Chip label="Under each stop" selected={data.mapLayout === 'each'} onPress={() => update({ mapLayout: 'each' })} />
              </ChipRow>
            ) : null}
            {data.map !== false && data.mapLayout !== 'each' ? (
              <SettingRow label="Start on nearest stop">
                <SmallButton
                  selected={data.nearest === true}
                  onPress={() => {
                    const on = data.nearest !== true;
                    update({ nearest: on });
                    // Turning it on is the moment to ask, if Leaf may not know where you are yet.
                    if (on) void hasLocationPermission().then((ok) => (ok ? null : askForLocation()));
                  }}
                >
                  <Text style={[styles.buttonLabel, { color: data.nearest === true ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                    {data.nearest === true ? 'On' : 'Off'}
                  </Text>
                </SmallButton>
              </SettingRow>
            ) : null}
            {data.map !== false && stops.length > 1 && data.mapLayout !== 'each' ? (
              <ChipRow label="Watch">
                {orderedStops(data).map((s) => (
                  <Chip key={s.id} label={stopTitle(s)} selected={watch?.id === s.id} onPress={() => update({ watch: s.id })} icon={Eye} />
                ))}
              </ChipRow>
            ) : null}
          </Section>

          <Section
            title="Transperth"
            summary={`${polling.liveTrains ? `Live trains · ${POLL_MODES[polling.mode].label.toLowerCase()}` : 'Live trains off'}${timetable.hasData ? ` · timetable checked ${agoLong(clock - timetable.syncedAt)}` : ' · timetable not downloaded'}`}
            open={section === 'data'}
            onToggle={() => toggle('data')}
          >
            <SettingRow label="Live trains">
              <SmallButton selected={polling.liveTrains} onPress={() => polling.setLiveTrains(!polling.liveTrains)}>
                <Text style={[styles.buttonLabel, { color: polling.liveTrains ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{polling.liveTrains ? 'On' : 'Off · timetable'}</Text>
              </SmallButton>
            </SettingRow>
            {polling.liveTrains ? (
              <>
                <ChipRow label="Check every">
                  {(Object.keys(POLL_MODES) as PollMode[]).map((mode) => (
                    <Chip key={mode} label={`${POLL_MODES[mode].label} · ${POLL_MODES[mode].baseMs / 1000}s`} selected={polling.mode === mode} onPress={() => polling.setMode(mode)} />
                  ))}
                </ChipRow>
                <SettingRow label="Only stops near me">
                  <SmallButton
                    selected={polling.nearOnly}
                    onPress={() => {
                      const on = !polling.nearOnly;
                      polling.setNearOnly(on);
                      if (on) void hasLocationPermission().then((ok) => (ok ? null : askForLocation()));
                    }}
                  >
                    <Text style={[styles.buttonLabel, { color: polling.nearOnly ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{polling.nearOnly ? 'On' : 'Off'}</Text>
                  </SmallButton>
                </SettingRow>
                <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
                  {polling.nearOnly
                    ? 'Leaf only asks Transperth for live times at the stops and stations you could walk to - not ones you’re nowhere near. Those show the timetable instead, marked “not live updating”, and you can still tap their status line to refresh by hand. It uses your location while the app is open; without it, every stop updates as usual.'
                    : 'Every stop on your cards is asked about, wherever you are.'}
                </Text>
                {polling.nearOnly ? (
                  <ChipRow label="Walking distance">
                    {NEAR_RADII_M.map((m) => (
                      <Chip key={m} label={m < 1000 ? `${m} m · ${Math.round(m / 80)} min` : `${m / 1000} km · ${Math.round(m / 80)} min`} selected={polling.radiusM === m} onPress={() => polling.setRadiusM(m)} />
                    ))}
                  </ChipRow>
                ) : null}
                <SettingRow label="Rest between trains">
                  <SmallButton selected={polling.rest} onPress={() => polling.setRest(!polling.rest)}>
                    <Text style={[styles.buttonLabel, { color: polling.rest ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{polling.rest ? 'On' : 'Off'}</Text>
                  </SmallButton>
                </SettingRow>
                <SettingRow label="Faster as a train nears">
                  <SmallButton selected={polling.boost} onPress={() => polling.setBoost(!polling.boost)}>
                    <Text style={[styles.buttonLabel, { color: polling.boost ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{polling.boost ? 'On' : 'Off'}</Text>
                  </SmallButton>
                </SettingRow>
              </>
            ) : null}
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
              {`These apply to every TransTrack card. ${polling.nearOnly ? `Live times are only asked for stops and stations within ${polling.radiusM < 1000 ? `${polling.radiusM} m` : `${polling.radiusM / 1000} km`} of you (the rest show the timetable), and only while Leaf can see where you are. ` : ''}Leaf asks Transperth about each station every ${POLL_MODES[polling.mode].baseMs / 1000} s${polling.rest ? ', less often (every 3 to 5 minutes) while the timetable says nothing is due for a while' : ''}${polling.boost ? ', and faster as a train gets close while a card is open on Root' : ''}. It never makes more than ${POLL_MODES[polling.mode].perMinute} requests a minute in all. Transperth limits how often it can be asked; when it says it’s busy Leaf waits, and shows the timetable meanwhile.`}
            </Text>
            {BUS_LIVE_SOURCE_ENABLED ? (
              <>
                <SettingRow label="Realtime buses (experimental)">
                  <SmallButton selected={realtime} onPress={() => setBusRealtime(card.id, !realtime)}>
                    <Text style={[styles.buttonLabel, { color: realtime ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{realtime ? 'On' : 'Off'}</Text>
                  </SmallButton>
                </SettingRow>
                {realtime ? <BusLiveStatus /> : null}
              </>
            ) : null}
            <SettingRow label={timetable.busy ? 'Checking the timetable…' : 'Timetable'}>
              {timetable.busy ? (
                <ActivityIndicator size="small" color={colors.textMuted} />
              ) : (
                <SmallButton onPress={() => void ensureTimetable(false, true)}>
                  <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Check for updates</Text>
                </SmallButton>
              )}
            </SettingRow>
            <Text style={[styles.hint, { color: timetable.error ? colors.danger : colors.textMuted, fontFamily: fonts.regular }]}>
              {timetable.error ??
                (timetable.hasData
                  ? `Last checked ${agoLong(clock - timetable.syncedAt)}${timetable.checkedAt && clock - timetable.checkedAt < 3600_000 ? (timetable.updated ? ' · a newer timetable was downloaded' : ' · already the latest') : ''}. It sharpens train and bus times, and stands in when Transperth’s live times can’t be had. Checked by itself weekly.`
                  : 'Not downloaded yet - it downloads by itself (about 28 MB) once you have a train station or bus stop here.')}
            </Text>
          </Section>

          <Section title="Stop alert" summary={stopAlertSummary(data)} open={section === 'stopalert'} onToggle={() => toggle('stopalert')}>
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
              A group is a journey: its stops, in order, are the start, the interchanges and the end. “I’ve started” on the card follows the whole thing - get off at each next stop, change, and on - or tap “I’m on this train” on a departure to alert for just that leg. Below, pick where to get off after the last stop (optional). Times come from the timetable, so nothing is polled, plus one live check shortly before the station two stops short. It shows as a live notification - there is no alarm.
            </Text>
            <SettingRow label="Two quiet beeps on headphones">
              <SmallButton selected={stopBeeps} onPress={() => useUiStore.getState().setStopBeeps(!stopBeeps)}>
                <Text style={[styles.buttonLabel, { color: stopBeeps ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{stopBeeps ? 'On' : 'Off'}</Text>
              </SmallButton>
            </SettingRow>
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
              Shortly before your stop, two soft beeps - only when the sound is going to headphones, never the speaker. Off unless you turn it on.
            </Text>
            {(groups.length > 0 ? groups : [null]).map((group) => {
              const own = group ? orderedStops(data).filter((s) => groupOf(data, s)?.id === group.id) : (data.stops ?? []);
              const lines = [...new Set(own.filter((s): s is TrainStop => s.kind === 'train').map((s) => s.line))];
              const source = group ?? data;
              const chosen: AlertTarget | null = source.alertTarget ?? (source.alertStation ? { kind: 'train', line: '', station: source.alertStation } : null);
              const choose = (target: AlertTarget | null) => {
                if (group) update({ groups: groups.map((g) => (g.id === group.id ? { ...g, alertTarget: target ?? undefined, alertStation: undefined } : g)) });
                else update({ alertTarget: target ?? undefined, alertStation: undefined });
                // Its timetable is what says when a train or bus gets there.
                if (target?.kind === 'bus') void loadBusStops([target.stopId]);
                if (target) void ensureTimetable();
              };
              return <AlertTargetPicker key={group?.id ?? 'card'} label={group ? `${group.name} \u00b7 then get off at` : 'Then get off at'} chosen={chosen} startLine={lines[0] ?? null} onChoose={choose} />;
            })}
          </Section>

          <Section title="Leave alert" summary={data.leave?.enabled ? 'On' : 'Off'} open={section === 'leave'} onToggle={() => toggle('leave')}>
            <LeaveSettings card={card} data={data} update={update} />
          </Section>

          <Section title="Schedule" summary={scheduleSummary(data.schedule)} open={section === 'schedule'} onToggle={() => toggle('schedule')}>
            <ScheduleSettings data={data} update={update} />
          </Section>
        </>
      ) : null}

      <Text style={[styles.attribution, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Train times live from Transperth. Bus times come from Transperth’s timetable. {SPATIAL_DATA_CREDIT}.
      </Text>
    </>
  );
}

/** Where to get off: any line and station, or a bus stop. */
function AlertTargetPicker({ label, chosen, startLine, onChoose }: { label: string; chosen: AlertTarget | null; startLine: string | null; onChoose: (target: AlertTarget | null) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [line, setLine] = useState<string | null>(chosen?.kind === 'train' && chosen.line ? chosen.line : startLine);
  const [busOpen, setBusOpen] = useState(false);
  return (
    <>
      <ChipRow label={label}>
        <Chip label="Off" selected={!chosen} onPress={() => { setBusOpen(false); onChoose(null); }} />
        {TRAIN_LINES.map((l) => (
          <Chip key={l} label={l.replace(/ Line$/, '')} selected={!busOpen && line === l} onPress={() => { setBusOpen(false); setLine(l); }} />
        ))}
        <Chip label={chosen?.kind === 'bus' ? `Bus stop \u00b7 ${chosen.name}` : 'Bus stop\u2026'} selected={busOpen || chosen?.kind === 'bus'} onPress={() => setBusOpen((v) => !v)} />
      </ChipRow>
      {!busOpen && line ? (
        <ChipRow label={`${line.replace(/ Line$/, '')} line station`}>
          {lineStations(line).map((st) => (
            <Chip
              key={st}
              label={stationLabel(st)}
              selected={chosen?.kind === 'train' && chosen.station === st}
              onPress={() => onChoose({ kind: 'train', line, station: st })}
            />
          ))}
        </ChipRow>
      ) : null}
      {busOpen ? (
        <BusPicker
          onPick={(stop) => {
            setBusOpen(false);
            onChoose({ kind: 'bus', stopId: stop.stopId, code: stop.code, name: stop.name });
          }}
        />
      ) : null}
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        {chosen ? `Alerting at ${targetLabel(chosen)}${chosen.kind === 'bus' ? ` (stop ${chosen.code})` : ''}.` : 'Pick a line then a station, or a bus stop.'}
      </Text>
    </>
  );
}

/** The stop alert section's one line: where it gets off, per group. */
function stopAlertSummary(data: CommuteData): string {
  const groups = data.groups ?? [];
  const labelOf = (d: { alertTarget?: AlertTarget; alertStation?: string }) => (d.alertTarget ? targetLabel(d.alertTarget) : d.alertStation ? stationLabel(d.alertStation) : null);
  const set = groups.length > 0 ? groups.filter((g) => labelOf(g)).map((g) => `${g.name}: ${labelOf(g)}`) : labelOf(data) ? [labelOf(data) as string] : [];
  return set.length > 0 ? set.join(' · ') : 'Off';
}
