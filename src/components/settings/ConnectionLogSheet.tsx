import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Switch, Text, View } from 'react-native';

import { contextWords, formatGap, isUnseen, logAsText, logSize, summarise, useRequestLog, type LoggedRequest } from '@/data/requestLog';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { Chip } from '@/root/settingsParts';
import { Sheet } from '@/ui/Sheet';
import { pad } from '@/utils/formatTime';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

const PAGE = 60;
const KEEP_OPTIONS = [100, 200, 400, 1000];
const AUTO_OFF_OPTIONS: { label: string; ms: number }[] = [
  { label: 'Never', ms: 0 },
  { label: '30 min', ms: 30 * 60_000 },
  { label: '1 hour', ms: 3_600_000 },
  { label: '6 hours', ms: 6 * 3_600_000 },
  { label: '24 hours', ms: 24 * 3_600_000 },
];

const formatSize = (chars: number) => (chars < 1024 ? `${chars} B` : chars < 1024 * 1024 ? `${Math.round(chars / 1024)} KB` : `${(chars / 1024 / 1024).toFixed(1)} MB`);

/** The "while" filter: where the app was when it asked. */
const STATES: { id: string; label: string; test: (e: LoggedRequest) => boolean }[] = [
  { id: 'assistant', label: 'Asked by Leaf Assistant', test: (e) => e.context?.via === 'assistant' },
  { id: 'open', label: 'App open', test: (e) => e.context?.app === 'foreground' && e.context.locked !== true && e.context.screenOn !== false },
  { id: 'unseen', label: 'Nobody looking', test: isUnseen },
  { id: 'background', label: 'App in background', test: (e) => e.context?.app === 'background' },
  { id: 'locked', label: 'Phone locked', test: (e) => e.context?.locked === true },
  { id: 'dark', label: 'Screen off', test: (e) => e.context?.screenOn === false },
  { id: 'root', label: 'On Root', test: (e) => e.context?.page === 'Root' },
  { id: 'tiles', label: 'On Tiles', test: (e) => e.context?.page === 'Tiles' },
  { id: 'pinned', label: 'Tiles, card pinned', test: (e) => e.context?.page === 'Tiles' && e.context.pinned === true },
  { id: 'drawer', label: 'On Drawer', test: (e) => e.context?.page === 'Drawer' },
];

/** "00:05:09" (by hand: with `hour12: false`, just after midnight can read "24:05:09"). */
const clock = (at: number) => {
  const d = new Date(at);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => pad(n)).join(':');
};

/**
 * Settings → Advanced → View the connection log: every request noted while the log was on - name, what it's for,
 * endpoint, real or fake API, how it was started, the gap since the last like it, and what came back - filterable
 * by service, purpose and card, with a summary of who asks the most and how often.
 */
export function ConnectionLogSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const enabled = useUiStore((state) => state.connectionLog);
  const keepMax = useUiStore((state) => state.connectionLogMax);
  const autoOffMs = useUiStore((state) => state.connectionLogAutoOffMs);
  const offAt = useUiStore((state) => state.connectionLogOffAt);
  const entries = useRequestLog((state) => state.entries);
  const now = useNow();
  const [service, setService] = useState<string | null>(null);
  const [purpose, setPurpose] = useState<string | null>(null);
  const [card, setCard] = useState<string | null>(null);
  const [state, setState] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [shown, setShown] = useState(PAGE);

  const summary = useMemo(() => summarise(entries, now), [entries, now]);
  const services = useMemo(() => [...new Set(entries.map((e) => e.service))].sort(), [entries]);
  const purposes = useMemo(() => [...new Set(entries.filter((e) => !service || e.service === service).map((e) => e.purpose))].sort(), [entries, service]);
  const cards = useMemo(() => [...new Set(entries.filter((e) => (!service || e.service === service) && (!purpose || e.purpose === purpose)).map((e) => e.card))].sort(), [entries, service, purpose]);
  const filtered = useMemo(() => {
    const test = STATES.find((s) => s.id === state)?.test;
    return entries.filter((e) => (!service || e.service === service) && (!purpose || e.purpose === purpose) && (!card || e.card === card) && (!test || test(e))).reverse();
  }, [entries, service, purpose, card, state]);

  const pickService = (next: string | null) => {
    setService(next);
    setPurpose(null);
    setCard(null);
    setShown(PAGE);
  };

  const share = () => {
    haptics.step();
    void Share.share({ title: 'Leaf connection log', message: logAsText([...filtered].reverse()) });
  };
  const clear = () =>
    Alert.alert('Clear the connection log?', 'The requests noted so far are erased. Logging carries on if it’s on.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          haptics.success();
          useRequestLog.getState().clear();
          pickService(null);
        },
      },
    ]);

  const label = { color: colors.textFaint, fontFamily: fonts.bold };

  return (
    <Sheet visible={visible} onClose={onClose} title="Connection log">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Surface material="inset" radius={16} style={styles.banner}>
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={[styles.summaryName, { color: colors.text, fontFamily: fonts.semibold }]}>Log requests</Text>
              <Text style={[styles.bannerText, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                {enabled
                  ? offAt
                    ? `On - switches itself off at ${clock(offAt).slice(0, 5)}`
                    : 'On'
                  : `Off - nothing new is noted${entries.length ? ' (what’s below is from before)' : ''}`}
                {`, ${entries.length} kept, about ${formatSize(logSize(entries))}`}
              </Text>
            </View>
            <Switch
              value={enabled}
              onValueChange={(on) => {
                haptics.step();
                useUiStore.getState().setConnectionLog(on);
              }}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor={enabled ? colors.accentInk : colors.textMuted}
            />
          </View>
          <Text style={[styles.limitLabel, { color: colors.textFaint, fontFamily: fonts.bold }]}>KEEP AT MOST</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {KEEP_OPTIONS.map((n) => (
              <Chip
                key={n}
                label={`${n} requests`}
                selected={keepMax === n}
                onPress={() => {
                  useUiStore.getState().setConnectionLogMax(n);
                  // A smaller limit trims what's there at once.
                  const kept = useRequestLog.getState().entries;
                  if (kept.length > n) useRequestLog.setState({ entries: kept.slice(-n) });
                }}
              />
            ))}
          </ScrollView>
          <Text style={[styles.limitLabel, { color: colors.textFaint, fontFamily: fonts.bold }]}>SWITCH OFF AFTER</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {AUTO_OFF_OPTIONS.map((o) => (
              <Chip key={o.label} label={o.label} selected={autoOffMs === o.ms} onPress={() => useUiStore.getState().setConnectionLogAutoOff(o.ms)} />
            ))}
          </ScrollView>
        </Surface>

        {entries.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            {enabled ? 'Nothing yet - requests show up here as cards and services make them.' : 'No requests logged.'}
          </Text>
        ) : (
          <>
            <Text style={[styles.heading, label]}>LAST HOUR</Text>
            <Surface material="inset" radius={16} style={styles.block}>
              {summary.services.map((s) => (
                <Pressable key={s.service} onPress={() => pickService(service === s.service ? null : s.service)} style={styles.summaryRow}>
                  <Text style={[styles.summaryName, { color: service === s.service ? colors.accentText : colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
                    {s.service}
                  </Text>
                  <Text style={[styles.summaryFigures, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={2}>
                    {`${s.lastHour}/h`}
                    {s.averageGapMs != null ? `, every ${formatGap(s.averageGapMs)}` : ''}
                    {s.failures ? `, ${s.failures} failed` : ''}
                  </Text>
                </Pressable>
              ))}
            </Surface>

            <Surface material="inset" radius={16} style={styles.block}>
              <Pressable onPress={() => (setState(state === 'unseen' ? null : 'unseen'), setShown(PAGE))} style={styles.summaryRow}>
                <Text style={[styles.summaryName, { color: state === 'unseen' ? colors.accentText : colors.text, fontFamily: fonts.semibold }]}>While nobody was looking</Text>
                <Text style={[styles.summaryFigures, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                  {summary.hour.total ? `${summary.hour.unseen} of ${summary.hour.total}${GAP}${Math.round((summary.hour.unseen / summary.hour.total) * 100)}%` : '-'}
                </Text>
              </Pressable>
            </Surface>

            <Text style={[styles.heading, label]}>WHO ASKS THE MOST</Text>
            <Surface material="inset" radius={16} style={styles.block}>
              {summary.consumers.length === 0 ? (
                <Text style={[styles.summaryFigures, { color: colors.textMuted, fontFamily: fonts.regular }]}>Nothing in the last hour.</Text>
              ) : (
                summary.consumers.slice(0, 6).map((c, index) => (
                  <Pressable key={c.card} onPress={() => (setCard(card === c.card ? null : c.card), setShown(PAGE))} style={styles.summaryRow}>
                    <Text style={[styles.summaryName, { color: card === c.card ? colors.accentText : colors.text, fontFamily: index === 0 ? fonts.bold : fonts.semibold }]} numberOfLines={1}>
                      {c.card === '-' ? 'No card' : c.card}
                    </Text>
                    <Text style={[styles.summaryFigures, { color: colors.textMuted, fontFamily: fonts.medium }]}>{`${c.count}${GAP}${Math.round(c.share * 100)}%`}</Text>
                  </Pressable>
                ))
              )}
            </Surface>

            <Text style={[styles.heading, label]}>FILTER</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label="All services" selected={service === null} onPress={() => pickService(null)} />
              {services.map((s) => (
                <Chip key={s} label={s} selected={service === s} onPress={() => pickService(service === s ? null : s)} />
              ))}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label="All purposes" selected={purpose === null} onPress={() => (setPurpose(null), setShown(PAGE))} />
              {purposes.map((p) => (
                <Chip key={p} label={p} selected={purpose === p} onPress={() => (setPurpose(purpose === p ? null : p), setShown(PAGE))} />
              ))}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label="All cards" selected={card === null} onPress={() => (setCard(null), setShown(PAGE))} />
              {cards.map((c) => (
                <Chip key={c} label={c === '-' ? 'No card' : c} selected={card === c} onPress={() => (setCard(card === c ? null : c), setShown(PAGE))} />
              ))}
            </ScrollView>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label="Any time" selected={state === null} onPress={() => (setState(null), setShown(PAGE))} />
              {STATES.map((s) => (
                <Chip key={s.id} label={s.label} selected={state === s.id} onPress={() => (setState(state === s.id ? null : s.id), setShown(PAGE))} />
              ))}
            </ScrollView>

            <Text style={[styles.count, { color: colors.textFaint, fontFamily: fonts.regular }]}>{`${Math.min(shown, filtered.length)} of ${filtered.length} requests, newest first`}</Text>
            {filtered.slice(0, shown).map((e) => (
              <Entry key={e.id} entry={e} open={open === e.id} onPress={() => setOpen(open === e.id ? null : e.id)} />
            ))}
            {filtered.length > shown ? (
              <PressableSurface material="inset" radius={16} style={styles.more} onPress={() => setShown((n) => n + PAGE)}>
                <Text style={[styles.moreText, { color: colors.text, fontFamily: fonts.medium }]}>Show more</Text>
              </PressableSurface>
            ) : null}

            <View style={styles.actions}>
              <PressableSurface material="inset" radius={16} style={styles.action} onPress={share}>
                <Text style={[styles.moreText, { color: colors.text, fontFamily: fonts.medium }]}>Share this view</Text>
              </PressableSurface>
              <PressableSurface material="inset" radius={16} style={styles.action} onPress={clear}>
                <Text style={[styles.moreText, { color: colors.danger, fontFamily: fonts.medium }]}>Clear log</Text>
              </PressableSurface>
            </View>
            <Text style={[styles.foot, { color: colors.textFaint, fontFamily: fonts.regular }]}>
              Real API: a documented, public API. Fake API: an unofficial or undocumented endpoint, or a page read for its data. Map tiles and images are loaded by the
              image loader and aren’t seen here. The newest {keepMax} requests are kept; keys are hidden and no headers or bodies are stored.
            </Text>
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}

function Entry({ entry: e, open, onPress }: { entry: LoggedRequest; open: boolean; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const failed = e.status === null || e.status >= 400;
  return (
    <Pressable onPress={onPress}>
      <Surface material="inset" radius={14} style={styles.entry}>
        <View style={styles.entryTop}>
          <Text style={[styles.entryTime, { color: colors.textFaint, fontFamily: fonts.medium }]}>{clock(e.at)}</Text>
          <Text style={[styles.entryName, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
            {e.name}
          </Text>
          <Text style={[styles.entryStatus, { color: failed ? colors.danger : colors.accentText, fontFamily: fonts.bold }]}>{e.status ?? 'ERR'}</Text>
        </View>
        <Text style={[styles.entryEndpoint, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={open ? undefined : 1}>
          {`${e.method} ${e.endpoint}`}
        </Text>
        <Text style={[styles.entryMeta, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={open ? undefined : 2}>
          {[
            e.purpose,
            e.card === '-' ? null : e.card,
            e.kind === 'fake' ? 'Fake API' : 'Real API',
            e.invocation,
            e.sinceLastMs != null ? `+${formatGap(e.sinceLastMs)} since last` : 'first',
            `${e.durationMs} ms`,
            ...(open ? [] : contextWords(e.context).slice(0, 3)),
          ]
            .filter(Boolean)
            .join(GAP)}
        </Text>
        {open ? (
          <>
            <Text style={[styles.entryMeta, { color: colors.textMuted, fontFamily: fonts.regular }]}>{e.description}</Text>
            <Text style={[styles.entryMeta, { color: colors.textMuted, fontFamily: fonts.regular }]}>{`Service: ${e.service}`}</Text>
            <Text style={[styles.entryMeta, { color: colors.textMuted, fontFamily: fonts.regular }]}>
              {`Made while: ${contextWords(e.context).join(GAP) || 'not recorded'}`}
            </Text>
            {e.error ? <Text style={[styles.entryMeta, { color: colors.danger, fontFamily: fonts.medium }]}>{e.error}</Text> : null}
          </>
        ) : null}
      </Surface>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 8,
  },
  banner: {
    padding: 14,
    gap: 10,
  },
  bannerText: {
    fontSize: 13,
    lineHeight: 18,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  switchText: {
    flex: 1,
    gap: 2,
  },
  limitLabel: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
  empty: {
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 28,
  },
  heading: {
    fontSize: 11,
    letterSpacing: 0.8,
    paddingTop: 6,
    paddingLeft: 4,
  },
  block: {
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 7,
  },
  summaryName: {
    flexShrink: 1,
    fontSize: 14,
  },
  summaryFigures: {
    flexShrink: 1,
    fontSize: 12,
    textAlign: 'right',
  },
  chips: {
    gap: 6,
    paddingRight: 8,
  },
  count: {
    fontSize: 12,
    paddingTop: 6,
    paddingLeft: 4,
  },
  entry: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 3,
  },
  entryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  entryTime: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  entryName: {
    flex: 1,
    fontSize: 14,
  },
  entryStatus: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  entryEndpoint: {
    fontSize: 11,
  },
  entryMeta: {
    fontSize: 11,
    lineHeight: 15,
  },
  more: {
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: {
    fontSize: 14,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 4,
  },
  action: {
    flex: 1,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  foot: {
    fontSize: 11,
    lineHeight: 16,
    paddingHorizontal: 4,
    paddingTop: 4,
  },
});
