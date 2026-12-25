import { Globe, RefreshCw } from 'lucide-react-native';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { PageId } from '@/consts/pages';
import type { RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { hostOf, isHttp } from '@/external/address';
import { askedFor, askFor, forgetAnswers, loadSlot, newEvent, nextAskAt, setFullOpen, useAnswers, useSlot, type Shape, type Slot } from '@/external/answers';
import { settingValue, settingValues, type CardInfo, type SettingField, type SettingValue } from '@/external/format';
import { CardParts } from '@/external/Parts';
import { remoteData, sourceIn, sourceOf, useRemoteStore, type CardServer, type RemoteCardData, type RemoteGap } from '@/external/store';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { retireRemote } from '@/root/retireRemote';
import { Chip, ChipRow, SettingRow, SmallButton, TextSetting } from '@/root/settingsParts';
import { SETTLE_DELAY } from '@/root/settleDelay';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { formatAgo } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';
import { newId } from '@/utils/newId';

/** What a new card of this kind starts with. */
export const newRemoteCard = (server: CardServer, info: CardInfo): RemoteCardData & Record<string, unknown> => ({
  server: server.id,
  kind: info.kind,
  ref: `${newId()}${newId()}`,
  settings: {},
});

const GAP_TEXT: Record<RemoteGap, string> = {
  'no-server': 'The server this card came from has been removed from Leaf.',
  'no-kind': 'The server doesn’t offer this card any more.',
  http: 'This card uses http, which is switched off in Settings → Backup & advanced.',
  off: 'This card is switched off in Settings → Cards & data → Remote cards.',
};

/**
 * A card a server describes (docs/EXTERNAL_CARDS.md): Leaf asks it for the parts, draws them, and passes taps back. It asks only
 * while the card can be seen, and where the card comes from is always written under it, which the server can't change.
 */
function RemoteBody({ card, expanded, fullscreen, narrow, header, openSettings }: WidgetBodyProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const data = remoteData(card);
  const servers = useRemoteStore((state) => state.servers);
  const allowHttp = useRemoteStore((state) => state.allowHttp);
  const { server, info, gap } = sourceIn({ servers, allowHttp }, data);
  const slot: Slot = fullscreen ? 'full' : 'root';
  const state = useSlot(card.id, slot);
  const fullOpen = useAnswers((s) => s.full.includes(card.id));

  const view: Shape['view'] = fullscreen ? 'fullscreen' : expanded ? 'expanded' : 'collapsed';
  const width: Shape['width'] = narrow ? 'half' : 'full';
  const asked = askedFor({ view, width }, info ? settingValues(info.settings, data.settings ?? {}) : null);

  useEffect(() => {
    if (!fullscreen) return;
    setFullOpen(card.id, true);
    return () => setFullOpen(card.id, false);
  }, [fullscreen, card.id]);

  const onRoot = useUiStore((s) => s.settledPage === PageId.Root);
  const appActive = useAppActive();
  const live = appActive && (fullscreen || (onRoot && !fullOpen));
  const askable = live && !gap;
  useEffect(() => {
    if (!askable) return;
    const at = nextAskAt(loadSlot(card.id, slot), asked, Date.now());
    if (at === null) return;
    const timer = setTimeout(() => void askFor(card.id, slot, { view, width }), Math.max(SETTLE_DELAY.remote, at - Date.now()));
    return () => clearTimeout(timer);
    // `state`: each answer or failure sets the next time.
  }, [askable, asked, state, card.id, slot, view, width]);

  // Full screen starts from what Root shows until its own answer is in.
  const inline = useSlot(card.id, 'root');
  const answer = state.answer ?? inline.answer;
  const note = [styles.note, { color: colors.textMuted, fontFamily: fonts.regular }];

  if (gap || !server) {
    return (
      <View style={styles.gap}>
        {header}
        <Text style={note}>{GAP_TEXT[gap ?? 'no-server']}</Text>
        {gap === 'off' || gap === 'http' ? null : (
          <View style={styles.start}>
            <SmallButton onPress={() => retireRemote(card)}>
              <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.medium }]}>Remove this card</Text>
            </SmallButton>
          </View>
        )}
        {server ? <From url={server.url} /> : null}
      </View>
    );
  }

  const again = () => {
    haptics.step();
    void askFor(card.id, slot, { view, width }, state.unsent);
  };

  return (
    <View style={styles.gap}>
      {header}
      {answer?.body ? (
        <CardParts
          key={state.done}
          body={answer.body}
          server={server.url}
          live={live}
          sending={state.sending}
          onEvent={(action, value, inputs) => void askFor(card.id, slot, { view, width }, newEvent(action, value, inputs))}
        />
      ) : null}
      {answer?.status === 'needs_setup' ? (
        <>
          <Text style={note}>{answer.message ?? 'This card needs setting up.'}</Text>
          {openSettings ? (
            <View style={styles.start}>
              <SmallButton selected onPress={openSettings}>
                <Text style={[styles.buttonText, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Set it up</Text>
              </SmallButton>
            </View>
          ) : null}
        </>
      ) : null}
      {!answer && !state.failure ? <ActivityIndicator size="small" color={colors.textMuted} style={styles.start} /> : null}
      {state.failure ? (
        <View style={styles.failure}>
          <Text style={[...note, styles.fill]}>
            {`${state.unsent ? 'That didn’t go through. ' : ''}${state.failure.text}${answer && state.at ? ` Updated ${formatAgo(state.at, now)}.` : ''}`}
          </Text>
          <SmallButton onPress={again}>
            <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.medium }]}>Try again</Text>
          </SmallButton>
        </View>
      ) : null}
      <From url={server.url} onRefresh={(expanded || fullscreen) && !state.failure && !state.sending ? again : undefined} />
    </View>
  );
}

/** Where the card comes from: always there, whatever the card itself says. */
function From({ url, onRefresh }: { url: string; onRefresh?: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.from}>
      <Globe size={11} color={colors.textFaint} />
      {/* The end of a long name is what says whose it is ("bank.com.example.net"). */}
      <Text style={[styles.fromText, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1} ellipsizeMode="head">
        {isHttp(url) ? `${hostOf(url)} · http` : hostOf(url)}
      </Text>
      {onRefresh ? (
        <Pressable onPress={onRefresh} hitSlop={12} accessibilityRole="button" accessibilityLabel="Refresh">
          <RefreshCw size={13} color={colors.textFaint} />
        </Pressable>
      ) : null}
    </View>
  );
}

function RemoteSettings({ card, update }: WidgetSettingsProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const data = remoteData(card);
  const servers = useRemoteStore((state) => state.servers);
  const allowHttp = useRemoteStore((state) => state.allowHttp);
  const { server, info } = sourceIn({ servers, allowHttp }, data);
  const saved = data.settings ?? {};
  const set = (key: string, value: SettingValue) => update({ settings: { ...saved, [key]: value } });
  return (
    <>
      {info?.settings.map((field) => (
        <View key={field.key}>
          <Field field={field} value={settingValue(field, saved[field.key])} onChange={(value) => set(field.key, value)} />
          {field.help ? <Text style={[styles.help, { color: colors.textFaint, fontFamily: fonts.regular }]}>{field.help}</Text> : null}
        </View>
      ))}
      {server ? (
        <SettingRow label="From">
          <Text style={[styles.buttonText, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1} ellipsizeMode="head">
            {hostOf(server.url)}
          </Text>
        </SettingRow>
      ) : null}
    </>
  );
}

function Field({ field, value, onChange }: { field: SettingField; value: SettingValue; onChange: (value: SettingValue) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  switch (field.type) {
    case 'switch':
      return (
        <SettingRow label={field.label}>
          <SmallButton selected={value === true} onPress={() => onChange(value !== true)}>
            <Text style={[styles.buttonText, { color: value === true ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{value === true ? 'On' : 'Off'}</Text>
          </SmallButton>
        </SettingRow>
      );
    case 'text':
      return <TextSetting label={field.label} value={String(value)} placeholder={field.placeholder} onSave={onChange} />;
    case 'number': {
      const n = value as number;
      // Adding 0.1 again and again drifts off the round numbers.
      const step = (by: number) => Number((n + by).toFixed(6));
      const down = step(-field.step);
      const up = step(field.step);
      return (
        <SettingRow label={field.label}>
          <SmallButton disabled={field.min !== null && down < field.min} onPress={() => onChange(down)}>
            <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.medium }]}>−</Text>
          </SmallButton>
          <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.semibold }]}>{String(n)}</Text>
          <SmallButton disabled={field.max !== null && up > field.max} onPress={() => onChange(up)}>
            <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.medium }]}>+</Text>
          </SmallButton>
        </SettingRow>
      );
    }
    case 'choice':
      return (
        <ChipRow label={field.label}>
          {field.options.map((option) => (
            <Chip key={option.value} label={option.label} selected={option.value === value} onPress={() => onChange(option.value)} />
          ))}
        </ChipRow>
      );
  }
}

export const remoteWidget: WidgetDefinition = {
  type: 'remote',
  name: 'Remote card',
  Icon: Globe,
  // A title you typed (when adding it, or in its settings) wins over whatever the server says.
  title: (card: RootCard) => {
    const { server, info } = sourceOf(card);
    return (info && server?.titles[info.kind]) || loadSlot(card.id, 'root').answer?.title || info?.title || 'Remote card';
  },
  Body: RemoteBody,
  Settings: RemoteSettings,
  half: (card: RootCard) => sourceOf(card).info?.half ?? false,
  summary: (card: RootCard) => {
    const { server } = sourceOf(card);
    return loadSlot(card.id, 'root').answer?.summary ?? (server ? hostOf(server.url) : 'Its server is gone');
  },
  // Its settings are for one server's card: they'd mean nothing to the next remote card added.
  archive: () => null,
  onRemove: (card: RootCard) => forgetAnswers(card.id),
  polls: true,
  hiddenFromPicker: true,
};

const styles = StyleSheet.create({
  gap: { gap: 12 },
  start: { alignSelf: 'flex-start' },
  fill: { flex: 1 },
  note: { fontSize: 13, lineHeight: 18 },
  help: { fontSize: 12, lineHeight: 16, paddingBottom: 10 },
  buttonText: { fontSize: 13 },
  failure: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  from: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  fromText: { flex: 1, fontSize: 11 },
});
