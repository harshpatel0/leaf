import { BusFront, Eye, Minus, Plus, Radio, Search, TrainFront, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PageId } from '@/consts/pages';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow, useNowSeconds } from '@/hooks/useNow';
import { searchStops, type TransitStop } from '@/native/transit';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { BoxedTime } from '@/root/widgets/commute/BoxedTime';
import { RailMap } from '@/root/widgets/commute/RailMap';
import {
  DEFAULT_LEAVE,
  ensureTimetable,
  isTracking,
  journeyTitle,
  loadBusStops,
  refreshTrains,
  stopTitle,
  toggleTracking,
  TRAIN_POLL_MS,
  trainKey,
  upcomingFor,
  useCommuteStore,
  type BusStop,
  type CommuteData,
  type CommuteStop,
  type LeaveAlert,
  type TrainStop,
  type Upcoming,
} from '@/root/widgets/commute/store';
import { delayMinutes, lineEnds, lineStations, stationLabel, TRAIN_LINES } from '@/root/widgets/commute/trains';
import { whereText } from '@/root/widgets/commute/describe';
import { TRAVEL_MODES } from '@/root/widgets/commute/travel';
import { Surface } from '@/ui/Surface';
import { formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';

const COLLAPSED_STOPS = 2;
const COLLAPSED_ROWS = 2;
const EXPANDED_ROWS = 4;
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const ATTRIBUTION = 'Bus times from Transperth’s timetable, free from www.transperth.wa.gov.au';

const newId = () => Math.random().toString(36).slice(2, 10);

/** The train stop the map watches: the chosen one, else the first train stop. */
function watchedStop(data: CommuteData): TrainStop | null {
  const trains = (data.stops ?? []).filter((s): s is TrainStop => s.kind === 'train');
  return trains.find((s) => s.id === data.watch) ?? trains[0] ?? null;
}

/** Keeps a set of stops fresh while `active`: live trains every 30s, bus timetable extracts in place. */
function useCommuteRefresh(stops: CommuteStop[], active: boolean) {
  const trainStops = stops.filter((s): s is TrainStop => s.kind === 'train');
  const busIds = stops.filter((s): s is BusStop => s.kind === 'bus').map((s) => s.stopId);
  const trainsKey = trainStops.map(trainKey).join(',');
  const busKey = busIds.join(',');
  const trainsRef = useRef(trainStops);
  useEffect(() => {
    trainsRef.current = trainStops;
  });

  useEffect(() => {
    if (!active || !trainsKey) return;
    const tick = () => trainsRef.current.forEach((stop) => void refreshTrains(stop));
    tick();
    const id = setInterval(tick, TRAIN_POLL_MS);
    return () => clearInterval(id);
  }, [active, trainsKey]);

  useEffect(() => {
    if (!active) return;
    if (busKey) void ensureTimetable();
  }, [active, busKey]);
}

/**
 * Commute: your train stations and bus stops, with what's leaving next as
 * boxed figures. Trains are live from Transperth (delays, platform, cars);
 * buses come from the official timetable, marked ~. Expanded, a wireframe
 * map shows the trains coming in to the station you watch.
 */
function CommuteBody({ card, expanded, fullscreen, header }: WidgetBodyProps) {
  const data = card.data as CommuteData;
  const stops = data.stops ?? [];
  const colors = useColors();
  const fonts = useFontFamily();
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  const appActive = useAppActive();
  const active = appActive && (onRoot || fullscreen);
  // Ticking each second while on screen; the minute clock otherwise.
  const minute = useNow();
  const now = useNowSeconds(active) || minute;
  const state = useCommuteStore();
  useCommuteRefresh(stops, active);

  const open = expanded || fullscreen;
  const shown = open ? stops : stops.slice(0, COLLAPSED_STOPS);
  const watch = open && data.map !== false ? watchedStop(data) : null;

  if (stops.length === 0) {
    return (
      <View style={styles.gap}>
        {header}
        <Text style={[styles.empty, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          Add a train station or bus stop in this card’s settings.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      {header}
      {watch ? (
        <View>
          <RailMap
            line={watch.line}
            station={watch.station}
            towards={watch.towards}
            departures={state.trains[trainKey(watch)]?.departures ?? []}
            now={now}
            height={fullscreen ? 300 : 190}
          />
          <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.medium }]}>
            {`Trains coming to ${stationLabel(watch.station)} · arrows show which way${watch.towards ? `, faded ones aren't going to ${stationLabel(watch.towards)}` : ''} · minutes until they get there`}
          </Text>
        </View>
      ) : null}
      {shown.map((stop) => (
        <StopBlock
          key={stop.id}
          stop={stop}
          rows={upcomingFor(stop, state, now, open ? EXPANDED_ROWS : COLLAPSED_ROWS)}
          now={now}
          live={stop.kind === 'train' ? { cardId: card.id, on: isTracking(data, stop.id, now) } : null}
        />
      ))}
      {!open && stops.length > COLLAPSED_STOPS ? (
        <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.medium }]}>+{stops.length - COLLAPSED_STOPS} more</Text>
      ) : null}
    </View>
  );
}

function StopBlock({ stop, rows, now, live }: { stop: CommuteStop; rows: Upcoming[]; now: number; live: { cardId: string; on: boolean } | null }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const error = useCommuteStore((state) => (stop.kind === 'train' ? state.trains[trainKey(stop)]?.error : state.timetable.error) ?? null);
  const loading = useCommuteStore((state) =>
    stop.kind === 'train' ? !state.trains[trainKey(stop)] : state.timetable.busy || !state.buses[stop.stopId],
  );
  const Icon = stop.kind === 'train' ? TrainFront : BusFront;
  const subtitle =
    stop.kind === 'train'
      ? `${stop.line}${stop.towards ? ` → ${stationLabel(stop.towards)}` : ''}`
      : `Stop ${stop.code}${stop.routes?.length ? ` · ${stop.routes.join(', ')}` : ''}`;

  return (
    <View style={styles.stop}>
      <View style={styles.stopHead}>
        <Icon size={15} color={colors.accent} />
        <Text style={[styles.stopName, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
          {stopTitle(stop)}
        </Text>
        <Text style={[styles.stopSub, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
          {subtitle}
        </Text>
        {live ? (
          <View style={styles.stopLive}>
            <LiveButton cardId={live.cardId} stopId={stop.id} on={live.on} />
          </View>
        ) : null}
      </View>
      {rows.length > 0 ? (
        <Text style={[styles.columnCaption, { color: colors.textFaint, fontFamily: fonts.bold }]}>
          {`LEAVES ${stopTitle(stop).toUpperCase()} IN`}
        </Text>
      ) : null}
      {rows.length === 0 ? (
        loading ? (
          <ActivityIndicator size="small" color={colors.textMuted} style={styles.loading} />
        ) : (
          <Text style={[styles.note, { color: error ? colors.danger : colors.textMuted, fontFamily: fonts.regular }]}>
            {error ?? 'Nothing leaving soon'}
          </Text>
        )
      ) : (
        rows.map((row) => <DepartureRow key={row.key} row={row} stop={stop} now={now} />)
      )}
    </View>
  );
}

function DepartureRow({ row, stop, now }: { row: Upcoming; stop: CommuteStop; now: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const train = row.train;
  const where = train && !train.cancelled && stop.kind === 'train' ? whereText(stop, row, now) : null;
  const delay = train ? delayMinutes(train) : null;
  const statusColor = train?.cancelled || (delay !== null && delay !== 0) ? colors.danger : colors.textMuted;
  const details = train
    ? [`Leaves ${formatClock(row.time)}`, train.platform ? `Plat ${train.platform}` : null, train.cars ? `${train.cars} cars` : null].filter(Boolean).join(' · ')
    : `Leaves ~${formatClock(row.time)}`;

  return (
    <View style={[styles.row, train?.cancelled && styles.cancelled]}>
      <View style={styles.rowTime}>
        <BoxedTime at={row.time} now={now} approx={row.kind === 'bus'} />
      </View>
      <View style={styles.rowText}>
        <View style={styles.rowTop}>
          {row.route ? (
            <Surface material="accent" radius={6} style={styles.routePill}>
              <Text style={[styles.routeText, { color: colors.accentInk, fontFamily: fonts.heavy }]}>{row.route}</Text>
            </Surface>
          ) : null}
          <Text style={[styles.destination, { color: colors.text, fontFamily: fonts.semibold }, train?.cancelled && styles.struck]} numberOfLines={1}>
            {`to ${row.destination}`}
          </Text>
        </View>
        <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {details}
          {train?.status ? <Text style={{ color: statusColor }}>{` · ${train.status}`}</Text> : null}
        </Text>
        {where ? (
          <Text style={[styles.detail, { color: colors.accent, fontFamily: fonts.medium }]} numberOfLines={2}>
            {where}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ settings

function CommuteSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as CommuteData;
  const stops = data.stops ?? [];
  const colors = useColors();
  const fonts = useFontFamily();
  const [adding, setAdding] = useState<'train' | 'bus' | null>(null);
  const trainStops = stops.filter((s): s is TrainStop => s.kind === 'train');
  const watch = watchedStop(data);

  const setStops = (next: CommuteStop[]) => {
    update({ stops: next });
    // After the store has the new list (it's read from there).
    setTimeout(() => void ensureTimetable(), 0);
  };
  const add = (stop: CommuteStop) => {
    haptics.tick();
    setStops([...stops, stop]);
    setAdding(null);
  };

  return (
    <>
      {stops.map((stop) => (
        <StopSetting
          key={stop.id}
          stop={stop}
          onChange={(next) => setStops(stops.map((s) => (s.id === stop.id ? next : s)))}
          onRemove={() => setStops(stops.filter((s) => s.id !== stop.id))}
        />
      ))}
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
      </SettingRow>
      {adding === 'train' ? <TrainPicker onPick={add} /> : null}
      {adding === 'bus' ? <BusPicker onPick={add} /> : null}

      {trainStops.length > 0 ? (
        <>
          <SettingRow label="Map">
            <SmallButton selected={data.map !== false} onPress={() => update({ map: data.map === false })}>
              <Text style={[styles.buttonLabel, { color: data.map !== false ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                {data.map !== false ? 'On' : 'Off'}
              </Text>
            </SmallButton>
          </SettingRow>
          {data.map !== false && trainStops.length > 1 ? (
            <ChipRow label="Watch">
              {trainStops.map((s) => (
                <Chip key={s.id} label={stationLabel(s.station)} selected={watch?.id === s.id} onPress={() => update({ watch: s.id })} icon={Eye} />
              ))}
            </ChipRow>
          ) : null}
        </>
      ) : null}

      {stops.length > 0 ? <LeaveSettings card={card} data={data} update={update} /> : null}

      <Text style={[styles.attribution, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Train times live from Transperth. {ATTRIBUTION}.
      </Text>
    </>
  );
}

function StopSetting({ stop, onChange, onRemove }: { stop: CommuteStop; onChange: (next: CommuteStop) => void; onRemove: () => void }) {
  const colors = useColors();
  const table = useCommuteStore((state) => (stop.kind === 'bus' ? state.buses[stop.stopId] : null));
  useEffect(() => {
    if (stop.kind === 'bus') void loadBusStops([stop.stopId]);
  }, [stop]);
  const label = stop.kind === 'train' ? `${stationLabel(stop.station)} · ${stop.line.replace(/ Line$/, '')}` : `${stop.name} (${stop.code})`;

  return (
    <>
      <SettingRow label={label}>
        <SmallButton onPress={onRemove}>
          <X size={16} color={colors.text} />
        </SmallButton>
      </SettingRow>
      {stop.kind === 'train' ? (
        <ChipRow label="Towards">
          <Chip label="Any" selected={!stop.towards} onPress={() => onChange({ ...stop, towards: null })} />
          {(lineEnds(stop.line) ?? [])
            .filter((end) => end !== stop.station)
            .map((end) => (
              <Chip key={end} label={stationLabel(end)} selected={stop.towards === end} onPress={() => onChange({ ...stop, towards: end })} />
            ))}
        </ChipRow>
      ) : table && table.routes.length > 1 ? (
        <ChipRow label="Routes">
          {table.routes.map((route) => {
            const on = stop.routes?.includes(route) ?? false;
            return (
              <Chip
                key={route}
                label={route}
                selected={on}
                onPress={() => {
                  const next = on ? (stop.routes ?? []).filter((r) => r !== route) : [...(stop.routes ?? []), route];
                  onChange({ ...stop, routes: next.length ? next : null });
                }}
              />
            );
          })}
        </ChipRow>
      ) : null}
    </>
  );
}

function TrainPicker({ onPick }: { onPick: (stop: TrainStop) => void }) {
  const [line, setLine] = useState<string | null>(null);
  const [station, setStation] = useState<string | null>(null);
  const colors = useColors();
  const fonts = useFontFamily();
  const ends = line ? (lineEnds(line) ?? []) : [];

  return (
    <View style={styles.picker}>
      <ChipRow label="Line">
        {TRAIN_LINES.map((l) => (
          <Chip
            key={l}
            label={l.replace(/ Line$/, '')}
            selected={line === l}
            onPress={() => {
              setLine(l);
              setStation(null);
            }}
          />
        ))}
      </ChipRow>
      {line ? (
        <ChipRow label="Station">
          {lineStations(line).map((s) => (
            <Chip key={s} label={stationLabel(s)} selected={station === s} onPress={() => setStation(s)} />
          ))}
        </ChipRow>
      ) : null}
      {line && station ? (
        <ChipRow label="Towards">
          <Chip label="Any" onPress={() => onPick({ kind: 'train', id: newId(), line, station, towards: null })} />
          {ends
            .filter((end) => end !== station)
            .map((end) => (
              <Chip key={end} label={stationLabel(end)} onPress={() => onPick({ kind: 'train', id: newId(), line, station, towards: end })} />
            ))}
        </ChipRow>
      ) : (
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          {line ? 'Pick your station' : 'Pick a line'}
        </Text>
      )}
    </View>
  );
}

function BusPicker({ onPick }: { onPick: (stop: BusStop) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const timetable = useCommuteStore((state) => state.timetable);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TransitStop[]>([]);
  // Knows whether the timetable's there (search needs it).
  useEffect(() => {
    void ensureTimetable();
  }, []);

  useEffect(() => {
    if (!timetable.hasData || query.trim().length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchStops(query, 12).then((found) => {
        if (!cancelled) setResults(found);
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, timetable.hasData]);

  if (!timetable.hasData) {
    return (
      <View style={styles.picker}>
        <Text style={[styles.hint, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          Bus stops come from Transperth’s timetable: a one-off download of about 28 MB, then a weekly check for changes.
        </Text>
        <SettingRow label={timetable.busy ? 'Downloading…' : (timetable.error ?? 'Timetable')}>
          {timetable.busy ? (
            <ActivityIndicator size="small" color={colors.textMuted} />
          ) : (
            <SmallButton onPress={() => void ensureTimetable(true)}>
              <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Download</Text>
            </SmallButton>
          )}
        </SettingRow>
      </View>
    );
  }

  return (
    <View style={styles.picker}>
      <Surface material="inset" radius={17} style={styles.search}>
        <Search size={15} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Stop number or street"
          placeholderTextColor={colors.textFaint}
          autoCorrect={false}
          style={[styles.searchInput, { color: colors.text, fontFamily: fonts.medium }]}
        />
      </Surface>
      {results.map((stop) => (
        <Pressable
          key={stop.id}
          onPress={() => onPick({ kind: 'bus', id: newId(), stopId: stop.id, code: stop.code, name: stop.name, routes: null })}
          style={({ pressed }) => [styles.result, { borderTopColor: colors.border }, pressed && { backgroundColor: colors.tilePressed }]}
        >
          <Text style={[styles.resultCode, { color: colors.accent, fontFamily: fonts.bold }]}>{stop.code}</Text>
          <Text style={[styles.resultName, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
            {stop.name}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function LeaveSettings({ card, data, update }: { card: RootCard; data: CommuteData; update: (patch: Record<string, unknown>) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const stops = data.stops ?? [];
  const alert: LeaveAlert = { ...DEFAULT_LEAVE, stopId: stops[0]?.id ?? '', ...(data.leave ?? {}) };
  const travel = useCommuteStore((state) => state.travel[card.id]);
  const set = (patch: Partial<LeaveAlert>) => update({ leave: { ...alert, ...patch } });

  return (
    <>
      <SettingRow label="Leave alert">
        <SmallButton selected={alert.enabled} onPress={() => set({ enabled: !alert.enabled })}>
          <Text style={[styles.buttonLabel, { color: alert.enabled ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
            {alert.enabled ? 'On' : 'Off'}
          </Text>
        </SmallButton>
      </SettingRow>
      {alert.enabled ? (
        <>
          <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            A live notification counting down to when to leave, for the next train (or bus) you can make. Travel time from Google Maps.
          </Text>
          <ChipRow label="For">
            {stops.map((s) => (
              <Chip key={s.id} label={stopTitle(s)} selected={alert.stopId === s.id} onPress={() => set({ stopId: s.id })} />
            ))}
          </ChipRow>
          <Field label="From" value={alert.from} placeholder="Home address" onSave={(from) => set({ from })} />
          <ChipRow label="By">
            {TRAVEL_MODES.map((m) => (
              <Chip key={m.key} label={m.label} selected={alert.mode === m.key} onPress={() => set({ mode: m.key })} />
            ))}
          </ChipRow>
          <SettingRow label={`Spare time · ${alert.bufferMin} min`}>
            <SmallButton onPress={() => set({ bufferMin: Math.max(0, alert.bufferMin - 1) })}>
              <Minus size={16} color={colors.text} />
            </SmallButton>
            <SmallButton onPress={() => set({ bufferMin: Math.min(30, alert.bufferMin + 1) })}>
              <Plus size={16} color={colors.text} />
            </SmallButton>
          </SettingRow>
          <ChipRow label="Days">
            {DAY_LETTERS.map((letter, i) => {
              const on = alert.days[i] === '1';
              return (
                <Chip
                  key={i}
                  label={letter}
                  selected={on}
                  onPress={() => set({ days: alert.days.slice(0, i) + (on ? '0' : '1') + alert.days.slice(i + 1) })}
                />
              );
            })}
          </ChipRow>
          <Field label="From time" value={alert.start} placeholder="07:00" onSave={(start) => set({ start })} small />
          <Field label="Until" value={alert.end} placeholder="09:00" onSave={(end) => set({ end })} small />
          <Field label="Google Maps key" value={data.mapsKey ?? ''} placeholder="API key" onSave={(mapsKey) => update({ mapsKey })} secret />
          <Text style={[styles.hint, { color: travel?.error ? colors.danger : colors.textFaint, fontFamily: fonts.regular }]}>
            {!data.mapsKey
              ? 'Needs a Google Maps Platform key with the Routes API on (Google Cloud Console).'
              : travel?.error
                ? travel.error
                : travel?.seconds != null
                  ? `Google Maps: ${Math.round(travel.seconds / 60)} min to get there`
                  : 'Travel time is checked when the alert starts.'}
          </Text>
        </>
      ) : null}
    </>
  );
}

// ------------------------------------------------------------------ small parts

function ChipRow({ label, children }: { label: string; children: React.ReactNode }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={[styles.chipRow, { borderTopColor: colors.border }]}>
      <Text style={[styles.chipLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>{label}</Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

function Chip({ label, selected = false, onPress, icon: Icon }: { label: string; selected?: boolean; onPress: () => void; icon?: typeof Eye }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <SmallButton selected={selected} onPress={onPress}>
      <View style={styles.buttonRow}>
        {Icon ? <Icon size={13} color={selected ? colors.accentInk : colors.textMuted} /> : null}
        <Text style={[styles.chipText, { color: selected ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{label}</Text>
      </View>
    </SmallButton>
  );
}

/** A text setting saved on blur / done. */
function Field({ label, value, placeholder, onSave, secret = false, small = false }: { label: string; value: string; placeholder: string; onSave: (value: string) => void; secret?: boolean; small?: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(value);
  const save = () => {
    const next = text.trim();
    if (next !== value) onSave(next);
  };
  return (
    <SettingRow label={label}>
      <Surface material="inset" radius={17} style={[styles.field, small && styles.fieldSmall]}>
        <TextInput
          value={text}
          onChangeText={setText}
          onBlur={save}
          onSubmitEditing={save}
          returnKeyType="done"
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          secureTextEntry={secret}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.fieldInput, { color: colors.text, fontFamily: fonts.medium }]}
        />
      </Surface>
    </SettingRow>
  );
}

// ------------------------------------------------------------------ pinned / summary

/** Pinned to Tiles: the first stop's next departure, as a slim strip. */
function CommutePinned({ card }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const data = card.data as CommuteData;
  const colors = useColors();
  const fonts = useFontFamily();
  const appActive = useAppActive();
  const minute = useNow();
  const now = useNowSeconds(appActive) || minute;
  const state = useCommuteStore();
  const slim = useUiStore((s) => s.slimPinned);
  // The stop being tracked live, else the first one.
  const stop = data.stops?.find((s) => isTracking(data, s.id, now)) ?? data.stops?.[0] ?? null;
  useCommuteRefresh(stop ? [stop] : [], appActive);
  if (!stop) return null;
  const next = upcomingFor(stop, state, now, 1)[0];
  const Icon = stop.kind === 'train' ? TrainFront : BusFront;
  const where = next && stop.kind === 'train' && !next.train?.cancelled ? whereText(stop, next, now) : null;
  const named = data.name?.trim();
  const heading = named ? `${named} · ${stopTitle(stop)}` : stopTitle(stop);
  const detail = next
    ? `${next.route ? `${next.route} ` : ''}to ${next.destination}${next.train?.status ? ` · ${next.train.status}` : ''}`
    : 'Nothing leaving soon';

  return (
    <Surface radius={slim ? 14 : 18} style={[styles.pinned, slim && styles.pinnedSlim]}>
      <Pressable
        style={styles.pinnedMain}
        onPress={() => {
          useRootStore.getState().setFocusCard(card.id);
          useUiStore.getState().setCurrentPage(PageId.Root);
        }}
      >
        <Icon size={slim ? 14 : 16} color={colors.accent} />
        {slim ? (
          // Slim: one line — the stop, then where the train is (or what's next).
          <Text style={[styles.pinnedText, styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
            <Text style={{ color: colors.text, fontFamily: fonts.bold }}>{`${heading}  `}</Text>
            <Text style={where ? { color: colors.accent } : undefined}>{where ?? detail}</Text>
          </Text>
        ) : (
          <View style={styles.pinnedText}>
            <Text style={[styles.pinnedName, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
              {heading}
            </Text>
            <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
              {detail}
            </Text>
            {where ? (
              <Text style={[styles.detail, { color: colors.accent, fontFamily: fonts.medium }]} numberOfLines={2}>
                {where}
              </Text>
            ) : null}
          </View>
        )}
        {next ? <BoxedTime at={next.time} now={now} approx={next.kind === 'bus'} size="small" /> : null}
      </Pressable>
      {stop.kind === 'train' ? <LiveButton cardId={card.id} stopId={stop.id} on={isTracking(data, stop.id, now)} /> : null}
    </Surface>
  );
}

/**
 * Follow this stop's trains as a live notification — the next train your
 * way, where it is and when it reaches you — from any app. Tap again to stop.
 */
function LiveButton({ cardId, stopId, on }: { cardId: string; stopId: string; on: boolean }) {
  const colors = useColors();
  return (
    <SmallButton
      selected={on}
      onPress={() => {
        const started = toggleTracking(cardId, stopId);
        if (started) haptics.confirm();
        else haptics.tick();
      }}
    >
      <Radio size={16} color={on ? colors.accentInk : colors.text} />
    </SmallButton>
  );
}

function summary(card: RootCard): string {
  const data = card.data as CommuteData;
  const stop = data.stops?.[0];
  if (!stop) return 'Add a station or stop';
  const named = data.name?.trim() ? `${data.name.trim()} · ` : '';
  const now = Date.now();
  const next = upcomingFor(stop, useCommuteStore.getState(), now, 1)[0];
  if (!next) return `${named}${stopTitle(stop)}`;
  const minutes = Math.max(0, Math.ceil((next.time - now) / 60_000));
  return `${named}${stopTitle(stop)} → ${next.destination} · ${next.kind === 'bus' ? '~' : ''}${minutes} min`;
}

export const commuteWidget: WidgetDefinition = {
  type: 'commute',
  name: 'Commute',
  Icon: TrainFront,
  // Each card is a journey, named in its settings.
  title: (card: RootCard) => journeyTitle(card.data as CommuteData),
  Body: CommuteBody,
  Settings: CommuteSettings,
  Pinned: CommutePinned,
  summary,
};

const styles = StyleSheet.create({
  gap: {
    gap: 10,
  },
  empty: {
    fontSize: 14,
  },
  more: {
    fontSize: 12,
  },
  stop: {
    gap: 6,
  },
  stopHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stopName: {
    fontSize: 15,
    flexShrink: 1,
  },
  stopSub: {
    fontSize: 12,
    flexShrink: 1,
  },
  loading: {
    alignSelf: 'flex-start',
    marginVertical: 6,
  },
  note: {
    fontSize: 13,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 36,
  },
  cancelled: {
    opacity: 0.55,
  },
  // Fixed: "4 min", "22:45" and "~12 min" all line their text up.
  rowTime: {
    width: 118,
  },
  columnCaption: {
    fontSize: 10,
    letterSpacing: 0.8,
    marginBottom: -2,
  },
  caption: {
    fontSize: 11,
    marginTop: 4,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  routePill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  routeText: {
    fontSize: 12,
  },
  destination: {
    fontSize: 14,
    flexShrink: 1,
  },
  struck: {
    textDecorationLine: 'line-through',
  },
  detail: {
    fontSize: 12,
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  buttonLabel: {
    fontSize: 13,
  },
  picker: {
    gap: 4,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    paddingVertical: 4,
  },
  chipRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    gap: 8,
  },
  chipLabel: {
    fontSize: 13,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chipText: {
    fontSize: 13,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 14,
    marginTop: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  resultCode: {
    fontSize: 13,
    minWidth: 46,
  },
  resultName: {
    flex: 1,
    fontSize: 14,
  },
  field: {
    width: 180,
    height: 34,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  fieldSmall: {
    width: 90,
  },
  fieldInput: {
    fontSize: 14,
    paddingVertical: 0,
  },
  attribution: {
    fontSize: 11,
    lineHeight: 15,
    paddingTop: 10,
  },
  pinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 14,
    paddingRight: 10,
    paddingVertical: 10,
    marginHorizontal: 4,
  },
  // Settings → Slim pinned cards.
  pinnedSlim: {
    paddingVertical: 5,
    paddingLeft: 12,
    paddingRight: 8,
  },
  pinnedMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stopLive: {
    marginLeft: 'auto',
  },
  pinnedText: {
    flex: 1,
  },
  pinnedName: {
    fontSize: 14,
  },
});
