import { AppWindow, ArrowLeft, Globe, RefreshCw } from 'lucide-react-native';
import { useEffect, useRef, type RefObject } from 'react';
import { ActivityIndicator, Alert, BackHandler, Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';

import { PageId } from '@/consts/pages';
import { usePinnedStore } from '@/data/pinnedStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { AppIcon } from '@/external/AppIcon';
import { answerFor, askFor, forgetAnswers, giveKey, newEvent, nextAskAt, pageKey, useAnswer } from '@/external/answers';
import { CARDKIT, newerKit, settingValue, settingValues, viewOf, type CardInfo, type SettingField, type SettingValue } from '@/external/format';
import { KeyField } from '@/external/KeyField';
import { NamedIcon } from '@/external/NamedIcon';
import { CardParts } from '@/external/Parts';
import { closedFull, goBack, openPage, pageOf, tookFull, usePlace } from '@/external/places';
import { remoteData, sourceIn, sourceName, sourceOf, useRemoteStore, type CardServer, type RemoteCardData, type RemoteGap } from '@/external/store';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { useFullPage } from '@/root/fullPage';
import { retireRemote } from '@/root/retireRemote';
import { Chip, ChipRow, SettingRow, SmallButton, TextSetting } from '@/root/settingsParts';
import { SETTLE_DELAY } from '@/root/settleDelay';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { ProgressFill } from '@/ui/ProgressFill';
import { Surface } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { formatAgo } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';
import { newId } from '@/utils/newId';

/** What a new card of this kind starts with. */
export const newExternalCard = (server: CardServer, info: CardInfo): RemoteCardData & Record<string, unknown> => ({
  server: server.id,
  kind: info.kind,
  ref: `${newId()}${newId()}`,
  settings: {},
});

const GAP_TEXT: Record<RemoteGap, string> = {
  'no-server': 'Where this card came from has been removed from Leaf.',
  'no-kind': 'This card isn’t offered any more.',
  http: 'This card uses http, which is switched off in Settings → Backup & advanced.',
  off: 'This card is switched off in Settings → Cards & data.',
  newer: 'It’s made for a newer CardKit than this Leaf has.',
  untrusted: 'The app this card comes from is switched off in Settings → Cards & data → App cards.',
};

/** Asks for a card when it's due, for as long as it can be seen (`askable`). Its pin and its copies share one answer. */
function useAsking(cardId: string, page: string | null, asked: string, askable: boolean): void {
  const key = pageKey(cardId, page);
  const state = useAnswer(key);
  const justShown = useRef(false);
  useEffect(() => {
    justShown.current = askable;
  }, [askable]);
  useEffect(() => {
    if (!askable) return;
    const at = nextAskAt(answerFor(key), asked, Date.now(), justShown.current);
    justShown.current = false;
    if (at === null) return;
    // A page was opened by a tap, so it isn't kept waiting.
    const timer = setTimeout(() => void askFor(cardId, page), Math.max(page === null ? SETTLE_DELAY.remote : 0, at - Date.now()));
    return () => clearTimeout(timer);
    // `state`: each answer or failure sets the next time.
  }, [askable, asked, state, cardId, page, key]);
}

/**
 * A card a server or another app describes (docs/EXTERNAL_CARDS.md): Leaf asks it for the parts, draws them, and passes taps back. It asks only
 * while the card can be seen, and where the card comes from is always written under it, which the server can't change.
 */
function RemoteBody({ card, expanded, fullscreen, narrow, header, openSettings, openFullscreen }: WidgetBodyProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const data = remoteData(card);
  const servers = useRemoteStore((state) => state.servers);
  const allowHttp = useRemoteStore((state) => state.allowHttp);
  const { server, info, gap } = sourceIn({ servers, allowHttp }, data);
  const place = usePlace(card.id);
  // Folded up or half as wide, a card shows its own look and keeps your page for when it's opened.
  const roomy = expanded || fullscreen;
  const page = roomy ? pageOf(place) : null;
  const state = useAnswer(pageKey(card.id, page));
  const asked = JSON.stringify(info ? settingValues(info.settings, data.settings ?? {}) : null);

  const onRoot = useUiStore((s) => s.settledPage === PageId.Root);
  const appActive = useAppActive();
  const live = appActive && (fullscreen || onRoot);
  useAsking(card.id, page, asked, live && !gap);
  const box = useRef<View>(null);
  useWayBack(card.id, box, roomy && place.trail.length > 0, fullscreen);
  usePlaceOnScreen(card.id, box, place.trail.length);

  const { wantsFull } = place;
  useEffect(() => {
    if (!wantsFull || fullscreen) return;
    tookFull(card.id);
    openFullscreen?.();
  }, [wantsFull, fullscreen, openFullscreen, card.id]);

  const { answer } = state;
  // Every view came in the one answer, so opening and closing the card asks for nothing.
  const body = answer ? viewOf(answer, fullscreen ? 'fullscreen' : expanded ? 'expanded' : narrow ? 'half' : 'collapsed') : null;
  const note = [styles.note, { color: colors.textMuted, fontFamily: fonts.regular }];

  if (gap || !server) {
    return (
      <View style={styles.gap}>
        {header}
        <Text style={note}>{gap === 'newer' ? `${newerKit(info?.kit ?? 0)} Updating Leaf may help.` : GAP_TEXT[gap ?? 'no-server']}</Text>
        {gap === 'newer' && server && info ? (
          <View style={styles.start}>
            <SmallButton onPress={() => offerAnyway(server.id, info)}>
              <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.medium }]}>Use it anyway</Text>
            </SmallButton>
          </View>
        ) : null}
        {gap === 'newer' || gap === 'off' || gap === 'http' || gap === 'untrusted' ? null : (
          <View style={styles.start}>
            <SmallButton onPress={() => retireRemote(card)}>
              <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.medium }]}>Remove this card</Text>
            </SmallButton>
          </View>
        )}
        {server ? <From server={server} /> : null}
      </View>
    );
  }

  const again = () => {
    haptics.step();
    void askFor(card.id, page, state.unsent);
  };

  return (
    <View ref={box} style={styles.gap} collapsable={false}>
      {header}
      {page !== null ? (
        <Pressable onPress={() => leavePage(card.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
          <ArrowLeft size={19} color={colors.text} />
          <Text style={[styles.backText, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
            {answer?.title ?? 'Back'}
          </Text>
        </Pressable>
      ) : null}
      {body ? (
        <CardParts
          key={page}
          body={body}
          server={server.url}
          live={live}
          sending={state.sending}
          done={state.done}
          place={{ cardId: card.id, page }}
          onEvent={(action, value, inputs) => void askFor(card.id, page, newEvent(action, value, inputs))}
          // There's no room for a page in a small card, so it goes full screen.
          onOpen={(to, full) => openPage(card.id, to, !fullscreen && (full || !roomy))}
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
            {`${state.unsent ? 'That didn’t go through. ' : ''}${state.failure.text}${answer && state.at ? ` This is from ${formatAgo(state.at, now)}.` : ''}`}
          </Text>
          <SmallButton onPress={again}>
            <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.medium }]}>Try again</Text>
          </SmallButton>
        </View>
      ) : null}
      {state.failure?.needsKey && !server.app ? <KeyField url={server.url} onKey={(key) => giveKey(server.id, server.url, key)} /> : null}
      <From server={server} onRefresh={(expanded || fullscreen) && !state.failure && !state.sending ? again : undefined} />
    </View>
  );
}

/** Back from a page: to the one before, or out of the full screen if that's where it was opened from. */
const leavePage = (cardId: string) => {
  haptics.step();
  goBack(cardId);
};

/** Android's Back goes back a page first: in full screen, or on Root while the card can be seen. */
function useWayBack(cardId: string, box: RefObject<View | null>, on: boolean, fullscreen: boolean): void {
  const fullPage = useFullPage();
  const { from, trail, wantsFull } = usePlace(cardId);
  // A page that was opened by going full screen: back from it leaves the full screen too.
  const isBackOut = fullscreen && !wantsFull && from !== null && trail.length <= from;
  useEffect(() => {
    if (isBackOut) fullPage?.close();
  }, [isBackOut, fullPage]);
  useEffect(() => {
    if (!on) return;
    if (fullPage) return fullPage.onBack(() => goBack(cardId));
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (useUiStore.getState().settledPage !== PageId.Root) return false;
      let seen = false;
      // Answers before it returns.
      box.current?.measureInWindow((_x, y, _width, height) => {
        seen = height > 0 && y + height > 0 && y < Dimensions.get('window').height;
      });
      return seen && goBack(cardId);
    });
    return () => sub.remove();
  }, [on, fullPage, cardId, box]);
}

/** A page starts at its top, and going back returns to where you were. */
function usePlaceOnScreen(cardId: string, box: RefObject<View | null>, depth: number): void {
  const fullPage = useFullPage();
  const last = useRef(depth);
  const left = useRef<number[]>([]);
  useEffect(() => {
    const before = last.current;
    last.current = depth;
    if (depth === before) return;
    if (fullPage) {
      if (depth > before) left.current[before] = fullPage.y();
      const to = depth > before ? 0 : (left.current[depth] ?? 0);
      // Once what it goes to has been laid out.
      const timer = setTimeout(() => fullPage.scrollTo(to), 32);
      return () => clearTimeout(timer);
    }
    box.current?.measureInWindow((_x, y, _width, height) => {
      // Its top is out of sight, up above: bring it back.
      if (height > 0 && y < 0 && y + height > 0) useRootStore.getState().setFocusCard(cardId);
    });
  }, [depth, fullPage, cardId, box]);
}

function offerAnyway(serverId: string, info: CardInfo): void {
  Alert.alert(`Use ${info.title} anyway?`, `${newerKit(info.kit ?? 0)} Parts of it may be missing, look wrong or do nothing.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Use it anyway', onPress: () => useRemoteStore.getState().setNewer(serverId, info.kind, true) },
  ]);
}

/** Where the card comes from: always there, whatever the card itself says. */
function From({ server, onRefresh }: { server: CardServer; onRefresh?: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.from}>
      {server.app ? <AppIcon packageName={server.app.packageName} size={13} color={colors.textFaint} /> : <Globe size={11} color={colors.textFaint} />}
      {/* The end of a long address is what says whose it is ("bank.com.example.net"). */}
      <Text style={[styles.fromText, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1} ellipsizeMode={server.app ? 'tail' : 'head'}>
        {sourceName(server)}
      </Text>
      {onRefresh ? (
        <Pressable onPress={onRefresh} hitSlop={12} accessibilityRole="button" accessibilityLabel="Refresh">
          <RefreshCw size={13} color={colors.textFaint} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Pinned to Tiles: always one row, led by the card's title so it's clear whose it is, then the server's own small parts - or its
 * summary, if it has none. It asks while Tiles is showing, so it's current even when the card is hidden from Root.
 */
function RemotePinned({ card }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const slim = useUiStore((s) => s.slimPinned);
  const servers = useRemoteStore((s) => s.servers);
  const allowHttp = useRemoteStore((s) => s.allowHttp);
  const data = remoteData(card);
  const { server, info, gap } = sourceIn({ servers, allowHttp }, data);
  const { answer, sending } = useAnswer(card.id);
  const onTiles = useUiStore((s) => s.settledPage === PageId.Tiles);
  const live = useAppActive() && onTiles;
  useAsking(card.id, null, JSON.stringify(info ? settingValues(info.settings, data.settings ?? {}) : null), live && !gap);
  const pinned = gap ? null : answer?.pinned;
  const send = async (event: ReturnType<typeof newEvent>) => {
    await askFor(card.id, null, event);
    if (answerFor(card.id).unsent?.id === event.id) toast('That didn’t go through. The card on Root can try it again.');
  };
  return (
    <Surface material="card" radius={slim ? 14 : 18} style={styles.pin}>
      <Pressable
        onPress={() => touchPinned(card.id)}
        onLongPress={() => {
          haptics.grow();
          usePinnedStore.getState().unpinTarget({ kind: 'card', cardId: card.id });
        }}
        style={[styles.pinRow, slim && styles.pinRowSlim]}
      >
        <NamedIcon name={info?.icon ?? null} size={slim ? 16 : 20} color={colors.text} />
        <Text style={[styles.pinTitle, slim && styles.pinTextSlim, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
          {cardTitleOf(card)}
        </Text>
        <View style={styles.pinParts}>
          {pinned?.row && server ? (
            <CardParts body={pinned.row} server={server.url} live={live} sending={sending} onEvent={(action, value, inputs) => void send(newEvent(action, value, inputs))} onOpen={(page) => (openPage(card.id, page, true), touchPinned(card.id))} />
          ) : (
            <Text style={[styles.pinText, slim && styles.pinTextSlim, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={1}>
              {gap ? GAP_TEXT[gap] : (answer?.summary ?? (server ? sourceName(server) : ''))}
            </Text>
          )}
        </View>
      </Pressable>
      {pinned && pinned.fraction !== null ? <ProgressFill fraction={pinned.fraction} color={colors.accent} style={styles.pinBar} /> : null}
    </Surface>
  );
}

/** A tap on the pin: to the card on Root. */
function touchPinned(cardId: string): void {
  useRootStore.getState().setFocusCard(cardId);
  useUiStore.getState().setCurrentPage(PageId.Root);
}

function RemoteSettings({ card, update }: WidgetSettingsProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const data = remoteData(card);
  const servers = useRemoteStore((state) => state.servers);
  const allowHttp = useRemoteStore((state) => state.allowHttp);
  const { server, info, gap } = sourceIn({ servers, allowHttp }, data);
  const saved = data.settings ?? {};
  // One for each thing it can do, its blanks as dots (“turn on the … lights”).
  const phrases = (info && server?.actions[info.kind]) ? server.actions[info.kind].map((action) => action.phrases[0].replace(/\{\w+\}/g, '…')) : [];
  const set = (key: string, value: SettingValue) => update({ settings: { ...saved, [key]: value } });
  return (
    <>
      {info?.settings.map((field) => (
        <View key={field.key}>
          <Field field={field} value={settingValue(field, saved[field.key])} onChange={(value) => set(field.key, value)} />
          {field.help ? <Text style={[styles.help, { color: colors.textFaint, fontFamily: fonts.regular }]}>{field.help}</Text> : null}
        </View>
      ))}
      {server && info && (info.kit ?? 1) > CARDKIT ? (
        <>
          <Field field={{ ...SWITCH, key: 'newer', label: 'Use it anyway' }} value={gap !== 'newer'} onChange={(on) => (on ? offerAnyway(server.id, info) : useRemoteStore.getState().setNewer(server.id, info.kind, false))} />
          <Text style={[styles.help, { color: colors.textFaint, fontFamily: fonts.regular }]}>{newerKit(info.kit ?? 0)}</Text>
        </>
      ) : null}
      {info?.glance ? (
        <Field field={{ ...SWITCH, key: 'glance', label: 'Show in At a Glance' }} value={data.glance !== false} onChange={(on) => update({ glance: on })} />
      ) : null}
      {info?.assistant ? (
        <Field field={{ ...SWITCH, key: 'assistant', label: 'Answer Leaf Assistant' }} value={data.assistant !== false} onChange={(on) => update({ assistant: on })} />
      ) : null}
      {info?.assistant && data.assistant !== false && phrases.length > 0 ? (
        <Text style={[styles.help, { color: colors.textFaint, fontFamily: fonts.regular }]}>{`Say ${phrases.map((phrase) => `“${phrase}”`).join(', ')}`}</Text>
      ) : null}
      {server ? (
        <SettingRow label="From">
          <Text style={[styles.buttonText, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1} ellipsizeMode="head">
            {sourceName(server)}
          </Text>
        </SettingRow>
      ) : null}
    </>
  );
}

const SWITCH = { type: 'switch', help: null, default: true } as const;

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

const WIDGET_NAME = { remote: 'Remote card', app: 'App card' };

function ownTitle(card: RootCard): string {
  const { server, info } = sourceOf(card);
  return (info && server?.titles[info.kind]) || answerFor(card.id).answer?.title || info?.title || WIDGET_NAME[card.type === 'app' ? 'app' : 'remote'];
}

/** `cardTitle` without the registry, which imports this file. */
const cardTitleOf = (card: RootCard): string => {
  const { name } = card.data as { name?: unknown };
  return (typeof name === 'string' && name.trim()) || ownTitle(card);
};

export const remoteWidget: WidgetDefinition = {
  type: 'remote',
  name: WIDGET_NAME.remote,
  Icon: Globe,
  // A title you typed (when adding it, or in its settings) wins over whatever the server says.
  title: ownTitle,
  Body: RemoteBody,
  Settings: RemoteSettings,
  Pinned: RemotePinned,
  half: (card: RootCard) => sourceOf(card).info?.half ?? false,
  summary: (card: RootCard) => {
    const { server } = sourceOf(card);
    return answerFor(card.id).answer?.summary ?? (server ? sourceName(server) : 'Where it came from is gone');
  },
  // Its settings are for one server's card: they'd mean nothing to the next remote card added.
  archive: () => null,
  onRemove: (card: RootCard) => forgetAnswers(card.id),
  onFullscreenClose: (card: RootCard) => closedFull(card.id),
  polls: true,
  hiddenFromPicker: true,
};

/** The same card, from another app on the phone. A kind of its own, so either can be switched off without the other. */
export const appCardWidget: WidgetDefinition = { ...remoteWidget, type: 'app', name: WIDGET_NAME.app, Icon: AppWindow };

const styles = StyleSheet.create({
  gap: { gap: 12 },
  pin: { marginHorizontal: 4, overflow: 'hidden' },
  pinRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 18 },
  pinRowSlim: { minHeight: 42, paddingHorizontal: 14, gap: 10 },
  pinTitle: { fontSize: 16, flexShrink: 1, maxWidth: '45%' },
  pinParts: { flex: 1, overflow: 'hidden' },
  pinText: { fontSize: 13 },
  pinTextSlim: { fontSize: 12 },
  pinBar: { position: 'absolute', left: 0, bottom: 0, height: 3 },
  start: { alignSelf: 'flex-start' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
  backText: { flex: 1, fontSize: 15 },
  fill: { flex: 1 },
  note: { fontSize: 13, lineHeight: 18 },
  help: { fontSize: 12, lineHeight: 16, paddingBottom: 10 },
  buttonText: { fontSize: 13 },
  failure: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  from: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  fromText: { flex: 1, fontSize: 11 },
});
