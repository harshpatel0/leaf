import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { Check, ClipboardPaste, ExternalLink, Minus, Plus } from 'lucide-react-native';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, Share, StyleSheet, Switch, Text, TextInput, View, type TextStyle, type ViewStyle } from 'react-native';

import type { ColorPalette } from '@/consts/colors';
import { loadMore, useLongerList } from '@/external/answers';
import { hostOf } from '@/external/address';
import { LIMITS, type Align, type CardEvent, type Gap, type Keyboard, type ListItem, type Part, type SettingValue, type Size, type Span, type Tap, type TextStyleName, type Tone } from '@/external/format';
import { NamedIcon } from '@/external/NamedIcon';
import { Chart, onStep, Ring, SliderTrack } from '@/external/Shapes';
import { useRemoteImage } from '@/external/images';
import { useColors, useIsLightTheme } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow, useNowSeconds } from '@/hooks/useNow';
import { useFullPage } from '@/root/fullPage';
import { ChipScroll } from '@/ui/ChipScroll';
import { ProgressFill } from '@/ui/ProgressFill';
import { PressableSurface, Surface } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { formatAgo, formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';

/** What the parts of one card share. */
interface PartsContext {
  /** Its server's address. */
  server: string;
  /** The card is on screen: only then does it tick or fetch pictures. */
  live: boolean;
  /** The event on its way, if any: its part spins and the rest wait. */
  sending: CardEvent | undefined;
  /** Which card, and which of its pages; null in a preview. */
  place: { cardId: string; page: string | null } | null;
  /** The event on its way has taken long enough to show. */
  slow: boolean;
  /** Null in a preview, where nothing can be tapped. */
  send: ((tap: Tap) => void) | null;
  typed: Record<string, string>;
  type: (id: string, text: string) => void;
}

const Context = createContext<PartsContext | null>(null);
function useParts(): PartsContext {
  const value = useContext(Context);
  if (!value) throw new Error('A part drawn outside a card');
  return value;
}

/** The ids and starting text of every input in the card. */
function inputsIn(part: Part, out: Record<string, string> = {}): Record<string, string> {
  if (part.type === 'input') out[part.id] = part.value;
  else if ('children' in part) for (const child of part.children) inputsIn(child, out);
  return out;
}

/** A reply this quick needs no spinner: it would only flicker. */
const QUICK_MS = 300;

/** Draws a card's body. The same parts stay up from one answer to the next, so only what's different changes. */
export function CardParts({
  body,
  server,
  live,
  sending,
  done = 0,
  place = null,
  onEvent,
  onOpen,
}: {
  body: Part;
  server: string;
  live: boolean;
  sending?: CardEvent;
  /** Goes up with each event that worked, which clears what was typed. */
  done?: number;
  place?: PartsContext['place'];
  onEvent: ((action: string, value: SettingValue | null, inputs: Record<string, string>) => void) | null;
  /** To one of the card's pages, the full screen (`full`), or both. */
  onOpen?: (page: string | null, full: boolean) => void;
}) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [typedAt, setTypedAt] = useState(done);
  if (typedAt !== done) {
    setTypedAt(done);
    setTyped({});
  }
  const [slowId, setSlowId] = useState<string | null>(null);
  const sendingId = sending?.id;
  useEffect(() => {
    if (!sendingId) return;
    const timer = setTimeout(() => setSlowId(sendingId), QUICK_MS);
    return () => clearTimeout(timer);
  }, [sendingId]);
  const send = onEvent
    ? (tap: Tap) => {
        haptics.step();
        if (tap.copy) {
          // What it copied is shown: the button could say anything.
          const copied = tap.copy;
          void Clipboard.setStringAsync(copied).then(() => toast(`Copied “${copied.length > 40 ? `${copied.slice(0, 40)}…` : copied}”`));
        }
        if (tap.share) void Share.share({ message: tap.share }).catch(() => {});
        if (tap.open || tap.full) onOpen?.(tap.open ?? null, !!tap.full);
        if (!tap.action) return;
        const inputs = inputsIn(body);
        for (const id of Object.keys(inputs)) inputs[id] = typed[id] ?? inputs[id];
        onEvent(tap.action, tap.value, inputs);
      }
    : null;
  return (
    <Context.Provider value={{ server, live, place, sending, slow: !!sendingId && slowId === sendingId, send, typed, type: (id, text) => setTyped((now) => ({ ...now, [id]: text })) }}>
      <PartView part={body} />
    </Context.Provider>
  );
}

const GAP: Record<Gap, number> = { none: 0, small: 6, medium: 12, large: 20 };
const CROSS: Record<Align, ViewStyle['alignItems']> = { start: 'stretch', centre: 'center', end: 'flex-end', spread: 'stretch' };
const MAIN: Record<Align, ViewStyle['justifyContent']> = { start: 'flex-start', centre: 'center', end: 'flex-end', spread: 'space-between' };
const ICON_SIZE: Record<Size, number> = { small: 16, medium: 22, large: 34 };
const KEYBOARD = { text: 'default', number: 'decimal-pad', email: 'email-address', url: 'url' } as const satisfies Record<Keyboard, string>;

function toneColor(tone: Tone, colors: ColorPalette, light: boolean): string {
  switch (tone) {
    case 'normal':
      return colors.text;
    case 'muted':
      return colors.textMuted;
    case 'accent':
      return colors.accentText;
    case 'good':
      return light ? '#1B7F46' : '#5BD68A';
    case 'warning':
      return light ? '#8F5F00' : '#F2B84B';
    case 'bad':
      return colors.danger;
  }
}

function useTextStyle(style: TextStyleName, tone: Tone): TextStyle[] {
  const colors = useColors();
  const fonts = useFontFamily();
  const light = useIsLightTheme();
  const font = { big: fonts.heavy, title: fonts.semibold, body: fonts.regular, small: fonts.regular, mono: 'monospace', quote: fonts.medium }[style];
  return [styles[style], { color: toneColor(tone, colors, light), fontFamily: font }];
}

function PartView({ part }: { part: Part }) {
  const drawn = <PartBody part={part} />;
  return part.grow ? <View style={styles.grow}>{drawn}</View> : drawn;
}

function PartBody({ part }: { part: Part }) {
  const colors = useColors();
  const light = useIsLightTheme();
  switch (part.type) {
    case 'column':
      return (
        <Tappable tap={part.tap}>
          <View style={{ gap: GAP[part.gap], alignItems: CROSS[part.align] }}>{part.children.map((child) => <PartView key={child.key} part={child} />)}</View>
        </Tappable>
      );
    case 'grid':
      return <Grid part={part} />;
    case 'box':
      return (
        <Tappable tap={part.tap}>
          <View style={[styles.box, { backgroundColor: part.tone === 'normal' || part.tone === 'muted' ? colors.border : `${toneColor(part.tone, colors, light).slice(0, 7)}26` }]}>
            {part.children.map((child) => (
              <PartView key={child.key} part={child} />
            ))}
          </View>
        </Tappable>
      );
    case 'badge':
      return <Badge text={part.text} tone={part.tone} />;
    case 'stat':
      return <Stat part={part} />;
    case 'chart':
      return <Chart part={part} color={part.tone === 'accent' ? colors.accent : toneColor(part.tone, colors, light)} />;
    case 'ring':
      return <Ring part={part} color={part.tone === 'accent' ? colors.accent : toneColor(part.tone, colors, light)} />;
    case 'choice':
      return <Choice part={part} />;
    case 'slider':
    case 'stepper':
      return <Amount part={part} />;
    case 'row':
      if (part.scroll) return <Sideways part={part} />;
      return (
        <Tappable tap={part.tap}>
        <View style={[styles.row, { gap: GAP[part.gap], justifyContent: MAIN[part.align] }, part.wrap && styles.wrap]}>
          {part.children.map((child) => (
            // Long text gives way to what's beside it instead of pushing it off the card.
            <View key={child.key} style={child.grow ? styles.grow : styles.shrink}>
              <PartBody part={child} />
            </View>
          ))}
        </View>
        </Tappable>
      );
    case 'text':
      return <PlainText text={part.text} spans={part.spans} style={part.style} tone={part.tone} lines={part.lines} bold={part.bold} strike={part.strike} align={part.align} />;
    case 'icon':
      return <NamedIcon name={part.name} size={ICON_SIZE[part.size]} color={toneColor(part.tone, colors, light)} />;
    case 'image':
      return <Picture part={part} />;
    case 'list':
      return <List part={part} />;
    case 'button':
      return <Button part={part} />;
    case 'link':
      return <Link text={part.text} url={part.url} />;
    case 'input':
      return <Input part={part} />;
    case 'switch':
      return <Toggle part={part} />;
    case 'progress':
      return (
        <View style={[styles.track, { backgroundColor: colors.borderStrong }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(part.value * 100) }}>
          <ProgressFill fraction={part.value} color={part.tone === 'accent' ? colors.accent : toneColor(part.tone, colors, light)} style={styles.fill} />
        </View>
      );
    case 'time':
      return part.show === 'countdown' ? <Countdown part={part} /> : <Moment part={part} />;
    case 'divider':
      return <View style={[styles.divider, { backgroundColor: colors.border }]} />;
  }
}

interface PlainTextProps {
  text: string;
  spans?: Span[] | null;
  style: TextStyleName;
  tone: Tone;
  lines?: number | null;
  bold?: boolean;
  strike?: boolean;
  align?: 'start' | 'centre' | 'end';
}

const TEXT_ALIGN = { start: 'auto', centre: 'center', end: 'right' } as const;

function PlainText({ text, spans, style, tone, lines, bold, strike, align = 'start' }: PlainTextProps) {
  const textStyle = useTextStyle(style, tone);
  const fonts = useFontFamily();
  // The app's fonts have a file for each weight; the phone's own monospace takes a weight.
  const weight: TextStyle | null = !bold ? null : style === 'mono' ? { fontWeight: '700' } : style === 'big' ? null : { fontFamily: fonts.bold };
  const colors = useColors();
  const words = (
    <Text style={[textStyle, weight, { textAlign: TEXT_ALIGN[align] }, strike && styles.strike]} numberOfLines={lines ?? undefined}>
      {spans ? spans.map((span, i) => <Words key={i} span={span} />) : text}
    </Text>
  );
  return style === 'quote' ? <View style={[styles.quoted, { borderLeftColor: colors.accent }]}>{words}</View> : words;
}

/** Some words in a text: bold, a link… */
function Words({ span }: { span: Span }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { send } = useParts();
  const { url, open } = span;
  const goes = !!send && (!!url || !!open);
  return (
    <Text
      style={[
        span.code ? styles.code : span.bold ? { fontFamily: fonts.bold } : null,
        span.italic && styles.italic,
        span.strike && styles.strike,
        (url || open) && { color: colors.accentText, textDecorationLine: 'underline' },
      ]}
      accessibilityRole={goes ? 'link' : undefined}
      onPress={goes ? () => (open ? send({ action: null, value: null, open }) : url && leaveFor(url)) : undefined}
    >
      {span.text}
    </Text>
  );
}

/** "3 days", "2h 5m", "12 min", "45 s", then "now". */
function countdown(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  if (seconds <= 0) return 'now';
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day' : `${days} days`;
}

type TimePart = Extract<Part, { type: 'time' }>;

function Countdown({ part }: { part: TimePart }) {
  const { live } = useParts();
  const minute = useNow();
  // By the second only for its last few minutes; before that the minute clock will do.
  const close = part.at - minute < 3 * 60_000 && part.at - minute > -60_000;
  const second = useNowSeconds(live && close);
  return <PlainText text={countdown(part.at - Math.max(minute, second))} style={part.style} tone={part.tone} />;
}

function Moment({ part }: { part: TimePart }) {
  const now = useNow();
  return <PlainText text={part.show === 'ago' ? formatAgo(part.at, now) : formatClock(part.at)} style={part.style} tone={part.tone} />;
}

function Picture({ part }: { part: Extract<Part, { type: 'image' }> }) {
  const { server, live } = useParts();
  const colors = useColors();
  const light = useIsLightTheme();
  const uri = useRemoteImage(server, !light && part.srcDark ? part.srcDark : part.src, live);
  const shape = part.shape === 'round' ? styles.round : part.shape === 'card' ? styles.cornered : null;
  if (uri === null) return part.alt ? <PlainText text={part.alt} style="small" tone="muted" /> : null;
  return (
    <Tappable tap={part.tap}>
      <View style={[styles.picture, shape, { aspectRatio: part.ratio, backgroundColor: uri ? undefined : colors.border }]}>
        {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={part.alt} /> : null}
      </View>
      {part.caption ? (
        <View style={styles.caption}>
          <PlainText text={part.caption} style="small" tone="muted" />
        </View>
      ) : null}
    </Tappable>
  );
}

/** Whether this tap is the one on its way (and taking a while), and whether it can be tapped at all. */
function useTap(tap: Tap | null) {
  const { sending, slow, send } = useParts();
  const busy = !!tap?.action && slow && !!sending && sending.action === tap.action && sending.value === tap.value;
  return { busy, // Opening a page or copying something doesn't have to wait for a tap that's on its way.
    off: !tap || !send || (!!sending && !!tap.action), send };
}

/** Each thing in a list by what it is, not where: ticking one off or adding one leaves the rest alone. */
function keyed(items: ListItem[]): { item: ListItem; key: string }[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const name = `${item.tap?.action ?? ''}/${item.tap?.open ?? item.tap?.value ?? item.title}`;
    const nth = seen.get(name) ?? 0;
    seen.set(name, nth + 1);
    return { item, key: `${name}/${nth}` };
  });
}

function Item({ item, first }: { item: ListItem; first: boolean }) {
  const colors = useColors();
  const { busy, off, send } = useTap(item.tap);
  return (
    <Pressable
      disabled={off}
      accessibilityRole={item.checked !== null ? 'checkbox' : item.tap ? 'button' : undefined}
      accessibilityState={item.checked !== null ? { checked: item.checked } : undefined}
      onPress={() => item.tap && send?.(item.tap)}
      style={[styles.item, busy && styles.waiting, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
    >
      {item.checked !== null ? (
        <View style={[styles.tick, { borderColor: item.checked ? colors.accent : colors.borderStrong, backgroundColor: item.checked ? colors.accent : 'transparent' }]}>
          {item.checked ? <Check size={13} color={colors.accentInk} strokeWidth={3} /> : null}
        </View>
      ) : null}
      {item.image ? <Thumbnail src={item.image} /> : item.icon ? <NamedIcon name={item.icon} size={18} color={colors.textMuted} /> : null}
      <View style={styles.grow}>
        <PlainText text={item.title} style="body" tone={item.checked ? 'muted' : item.tone} strike={item.checked === true} />
        {item.detail ? <PlainText text={item.detail} style="small" tone="muted" /> : null}
        {item.progress !== null ? (
          <View style={[styles.track, styles.itemTrack, { backgroundColor: colors.borderStrong }]}>
            <ProgressFill fraction={item.progress} color={colors.accent} style={styles.fill} />
          </View>
        ) : null}
      </View>
      {item.badge ? <Badge text={item.badge} tone={item.tone === 'normal' ? 'accent' : item.tone} /> : null}
      {item.trailing ? <PlainText text={item.trailing} style="small" tone="muted" /> : null}
    </Pressable>
  );
}

/** A list, and what's been loaded after it. Full screen, more is loaded as you get near the end. */
function List({ part }: { part: Extract<Part, { type: 'list' }> }) {
  const colors = useColors();
  const { place } = useParts();
  const longer = useLongerList(place?.cardId ?? '', place?.page ?? null, part.id ?? '');
  const fullPage = useFullPage();
  const extra = part.more !== null && place ? longer : undefined;
  const items = extra ? [...part.items, ...extra.items] : part.items;
  const next = place && items.length < LIMITS.listItems ? (extra ? extra.next : part.more) : null;
  const { id, more } = part;
  const cardId = place?.cardId;
  const page = place?.page ?? null;
  const waiting = !!extra?.loading;
  const failed = !!extra?.failed;
  useEffect(() => {
    if (!fullPage || next === null || waiting || failed || !cardId || id === null || more === null) return;
    return fullPage.onNearEnd(() => void loadMore(cardId, page, id, more));
  }, [fullPage, next, waiting, failed, cardId, page, id, more]);
  return (
    <View>
      {keyed(items).map(({ item, key }, i) => (part.look === 'stories' ? <Story key={key} item={item} first={i === 0} /> : <Item key={key} item={item} first={i === 0} />))}
      {next !== null && cardId && id !== null && more !== null ? (
        <Pressable
          disabled={waiting}
          onPress={() => {
            haptics.step();
            void loadMore(cardId, page, id, more);
          }}
          accessibilityRole="button"
          style={[styles.more, { borderTopColor: colors.border }]}
        >
          {/* Over the words, so the list doesn't move. */}
          {waiting ? <ActivityIndicator size="small" color={colors.textMuted} style={StyleSheet.absoluteFill} /> : null}
          <View style={waiting && styles.hidden}>
            <PlainText text={failed ? 'Couldn’t load more. Try again' : 'Show more'} style="small" tone="accent" bold />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

/** An item laid out like a headline: bold, with its `trailing` under it, a few lines of `detail`, and a bigger picture. */
function Story({ item, first }: { item: ListItem; first: boolean }) {
  const colors = useColors();
  const { busy, off, send } = useTap(item.tap);
  return (
    <Pressable
      disabled={off}
      accessibilityRole={item.tap ? 'button' : undefined}
      onPress={() => item.tap && send?.(item.tap)}
      style={[styles.story, busy && styles.waiting, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
    >
      <View style={[styles.grow, styles.storyText]}>
        <PlainText text={item.title} style="body" tone={item.tone} lines={3} bold />
        {item.trailing ? <PlainText text={item.trailing} style="small" tone="muted" lines={1} /> : null}
        {item.detail ? <PlainText text={item.detail} style="small" tone="muted" lines={3} /> : null}
        {item.badge ? <Badge text={item.badge} tone="accent" /> : null}
      </View>
      {item.image ? <Thumbnail src={item.image} large /> : null}
    </Pressable>
  );
}

const SIDEWAYS: Record<Size, number> = { small: 120, medium: 180, large: 260 };

/** A row you swipe along. What has no width of its own is given one. */
function Sideways({ part }: { part: Extract<Part, { type: 'row' }> }) {
  const width = SIDEWAYS[part.size];
  return (
    <ChipScroll contentContainerStyle={[styles.sideways, { gap: GAP[part.gap] }]}>
      {part.children.map((child) => (
        <View key={child.key} style={HAS_WIDTH.includes(child.type) ? { maxWidth: SIDEWAYS.large } : { width: child.type === 'image' && child.shape === 'round' ? undefined : width }}>
          <PartBody part={child} />
        </View>
      ))}
    </ChipScroll>
  );
}
const HAS_WIDTH: Part['type'][] = ['text', 'badge', 'icon', 'button', 'link', 'ring', 'stat', 'time', 'row'];

/** Something that can be tapped as a whole; as it is when it can't. */
function Tappable({ tap, children }: { tap: Tap | null; children: ReactNode }) {
  const { busy, off, send } = useTap(tap);
  if (!tap) return children;
  return (
    <Pressable disabled={off} accessibilityRole="button" onPress={() => send?.(tap)} style={busy && styles.waiting}>
      {children}
    </Pressable>
  );
}

/** Even columns; the last row keeps its gaps, so what's in it lines up with what's above. */
function Grid({ part }: { part: Extract<Part, { type: 'grid' }> }) {
  const rows = Array.from({ length: Math.ceil(part.children.length / part.columns) }, (_, i) => part.children.slice(i * part.columns, (i + 1) * part.columns));
  const gap = { gap: GAP[part.gap] };
  return (
    <View style={gap}>
      {rows.map((row, i) => (
        <View key={i} style={[styles.gridRow, gap]}>
          {Array.from({ length: part.columns }, (_, n) => (
            <View key={row[n]?.key ?? n} style={styles.grow}>
              {row[n] ? <PartBody part={row[n]} /> : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function Badge({ text, tone }: { text: string; tone: Tone }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const light = useIsLightTheme();
  const ink = toneColor(tone, colors, light);
  return (
    <View style={[styles.badge, { borderColor: ink }]}>
      <Text numberOfLines={1} style={[styles.badgeText, { color: ink, fontFamily: fonts.semibold }]}>
        {text}
      </Text>
    </View>
  );
}

function Stat({ part }: { part: Extract<Part, { type: 'stat' }> }) {
  const colors = useColors();
  return (
    <View accessible>
      <View style={[styles.row, styles.statHead]}>
        {part.icon ? <NamedIcon name={part.icon} size={13} color={colors.textMuted} /> : null}
        <View style={styles.shrink}>
          <PlainText text={part.label} style="small" tone="muted" lines={1} />
        </View>
      </View>
      <PlainText text={part.value} style="big" tone="normal" lines={1} />
      {part.change ? <PlainText text={part.change} style="small" tone={part.tone === 'normal' ? 'muted' : part.tone} lines={1} bold /> : null}
    </View>
  );
}

function Thumbnail({ src, large }: { src: string; large?: boolean }) {
  const { server, live } = useParts();
  const colors = useColors();
  const uri = useRemoteImage(server, src, live);
  return <View style={[styles.thumbnail, large && styles.largeThumbnail, { backgroundColor: colors.border }]}>{uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>;
}

function Choice({ part }: { part: Extract<Part, { type: 'choice' }> }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { sending, send } = useParts();
  // The one that was tapped, until the source says which it is.
  const chosen = sending?.action === part.action ? sending.value : part.chosen;
  return (
    <View style={styles.inputBox}>
      {part.label ? <PlainText text={part.label} style="small" tone="muted" /> : null}
      <Options scroll={part.scroll}>
        {part.options.map((option) => {
          const on = option.value === chosen;
          return (
            <PressableSurface
              key={option.value}
              material={on ? 'accent' : 'inset'}
              radius={16}
              disabled={on || !send || !!sending}
              onPress={() => send?.({ action: part.action, value: option.value })}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={styles.option}
            >
              <Text numberOfLines={1} style={[styles.optionText, { color: on ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                {option.label}
              </Text>
            </PressableSurface>
          );
        })}
      </Options>
    </View>
  );
}

function Options({ scroll, children }: { scroll: boolean; children: ReactNode }) {
  if (scroll) return <ChipScroll accessibilityRole="radiogroup" contentContainerStyle={styles.tabs}>{children}</ChipScroll>;
  return (
    <View style={styles.options} accessibilityRole="radiogroup">
      {children}
    </View>
  );
}

/** Taps on a stepper this close together are sent as one. */
const SETTLE_MS = 700;

/** A slider or a stepper: moves at once, and sends the number it ends on. */
function Amount({ part }: { part: Extract<Part, { type: 'slider' | 'stepper' }> }) {
  const colors = useColors();
  const { sending, send } = useParts();
  const [moved, setMoved] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const waiting = useRef<(() => void) | null>(null);
  // Folding the card right after a tap still sends it.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      waiting.current?.();
    },
    [],
  );

  const { min, max, step } = part;
  // Where it was put, until the source says where it is.
  const value = moved ?? (sending?.action === part.action && typeof sending.value === 'number' ? sending.value : part.value);
  const off = !send || !!sending;
  const done = (next: number) => {
    waiting.current = null;
    setMoved(null);
    if (next !== part.value) send?.({ action: part.action, value: next });
  };
  const nudge = (by: number) => {
    const next = onStep(value + by, min, max, step);
    setMoved(next);
    clearTimeout(timer.current);
    waiting.current = () => done(next);
    timer.current = setTimeout(waiting.current, SETTLE_MS);
  };
  const shown = `${value}${part.unit}`;
  const label = part.label ? <PlainText text={part.label} style="body" tone="normal" /> : null;

  if (part.type === 'slider') {
    return (
      <View
        style={[styles.inputBox, !send && styles.waiting]}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={part.label ?? undefined}
        accessibilityValue={{ text: shown }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => !off && nudge(e.nativeEvent.actionName === 'increment' ? step : -step)}
      >
        <View style={[styles.row, styles.between]}>
          <View style={styles.shrink}>{label}</View>
          <PlainText text={shown} style="small" tone="muted" />
        </View>
        <SliderTrack value={value} min={min} max={max} step={step} off={off} onMove={setMoved} onDone={done} />
      </View>
    );
  }
  const side = (Icon: typeof Plus, name: string, by: number, atEnd: boolean) => (
    <PressableSurface material="inset" radius={17} disabled={off || atEnd} onPress={() => nudge(by)} accessibilityLabel={name} style={[styles.nudge, (!send || atEnd) && styles.waiting]}>
      <Icon size={16} color={colors.text} />
    </PressableSurface>
  );
  return (
    <View style={styles.toggle}>
      <View style={styles.grow}>{label}</View>
      {side(Minus, 'Less', -step, value <= min)}
      <View style={styles.amount}>
        <PlainText text={shown} style="title" tone="normal" align="centre" />
      </View>
      {side(Plus, 'More', step, value >= max)}
    </View>
  );
}

function Button({ part }: { part: Extract<Part, { type: 'button' }> }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { busy, off, send } = useTap(part.tap);
  const ink = part.kind === 'main' ? colors.accentInk : part.kind === 'danger' ? colors.danger : colors.text;
  const press = () => {
    if (!part.confirm) return send?.(part.tap);
    Alert.alert(part.text || 'Are you sure?', part.confirm, [
      { text: 'Cancel', style: 'cancel' },
      { text: part.text || 'Yes', style: part.kind === 'danger' ? 'destructive' : 'default', onPress: () => send?.(part.tap) },
    ]);
  };
  return (
    <PressableSurface
      material={part.kind === 'main' ? 'accent' : 'inset'}
      radius={18}
      disabled={off}
      onPress={press}
      accessibilityLabel={part.text || part.icon || undefined}
      style={[styles.button, !send && styles.waiting]}
    >
      {/* Over the label, not beside it, so the button keeps its size. */}
      {busy ? <ActivityIndicator size="small" color={ink} style={StyleSheet.absoluteFill} /> : null}
      {part.icon ? (
        <View style={busy && styles.hidden}>
          <NamedIcon name={part.icon} size={15} color={ink} />
        </View>
      ) : null}
      {part.text ? (
        <Text style={[styles.buttonText, busy && styles.hidden, { color: ink, fontFamily: fonts.semibold }]} numberOfLines={1}>
          {part.text}
        </Text>
      ) : null}
    </PressableSurface>
  );
}

/** What a link says is up to the server, so where it really goes is shown first. */
function leaveFor(url: string): void {
  Alert.alert(`Open ${hostOf(url)}?`, url, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Open', onPress: () => void Linking.openURL(url).catch(() => {}) },
  ]);
}

function Link({ text, url }: { text: string; url: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { send } = useParts();
  return (
    <Pressable
      hitSlop={8}
      disabled={!send}
      accessibilityRole="link"
      onPress={() => leaveFor(url)}
      style={styles.link}
    >
      <Text style={[styles.body, styles.shrink, { color: colors.accentText, fontFamily: fonts.medium }]}>{text}</Text>
      <ExternalLink size={13} color={colors.accentText} />
    </Pressable>
  );
}

function Input({ part }: { part: Extract<Part, { type: 'input' }> }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { typed, type } = useParts();
  const { off, send } = useTap(part.tap);
  // Only put in the field: nothing copied is sent until you send it.
  const paste = () => void Clipboard.getStringAsync().then((copied) => (copied ? type(part.id, copied.trim().slice(0, LIMITS.text)) : toast('Nothing to paste')));
  return (
    <View style={styles.inputBox}>
      {part.label ? <PlainText text={part.label} style="small" tone="muted" /> : null}
      <Surface material="inset" radius={17} style={[styles.field, part.paste && styles.pasteRoom, part.lines > 1 && { height: 20 * part.lines + 20, justifyContent: 'flex-start', paddingVertical: 10 }]}>
        <TextInput
          value={typed[part.id] ?? part.value}
          onChangeText={(text) => type(part.id, text)}
          multiline={part.lines > 1}
          // Enter makes a new line there, so a button has to send it.
          onSubmitEditing={() => part.lines === 1 && !off && part.tap && send?.(part.tap)}
          editable={!!send}
          maxLength={LIMITS.text}
          placeholder={part.placeholder}
          placeholderTextColor={colors.textFaint}
          keyboardType={KEYBOARD[part.keyboard]}
          autoCapitalize={part.keyboard === 'text' ? 'sentences' : 'none'}
          returnKeyType={part.lines > 1 ? undefined : part.tap ? 'send' : 'done'}
          accessibilityLabel={part.label ?? part.placeholder}
          style={[styles.fieldText, part.lines > 1 && styles.fieldLines, { color: colors.text, fontFamily: fonts.medium }]}
        />
        {part.paste ? (
          <Pressable disabled={!send} onPress={paste} hitSlop={10} accessibilityRole="button" accessibilityLabel="Paste" style={styles.paste}>
            <ClipboardPaste size={17} color={colors.accentText} />
          </Pressable>
        ) : null}
      </Surface>
    </View>
  );
}

function Toggle({ part }: { part: Extract<Part, { type: 'switch' }> }) {
  const colors = useColors();
  const { sending, send } = useParts();
  const busy = sending?.action === part.tap.action && sending.value === !part.on;
  // Where it was flicked to, until the server says where it is.
  const on = busy ? !part.on : part.on;
  return (
    <View style={styles.toggle}>
      <View style={styles.grow}>
        <PlainText text={part.label} style="body" tone="normal" />
      </View>
      <Switch
        value={on}
        disabled={!send || !!sending}
        onValueChange={(next) => send?.({ action: part.tap.action, value: next })}
        accessibilityLabel={part.label}
        trackColor={{ false: colors.borderStrong, true: colors.accent }}
        thumbColor={on ? colors.accentInk : colors.text}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  big: { fontSize: 28, lineHeight: 34 },
  title: { fontSize: 17, lineHeight: 23 },
  body: { fontSize: 15, lineHeight: 21 },
  small: { fontSize: 12.5, lineHeight: 17 },
  mono: { fontSize: 13, lineHeight: 19 },
  quote: { fontSize: 15, lineHeight: 22 },
  quoted: { borderLeftWidth: 3, paddingLeft: 12 },
  code: { fontFamily: 'monospace', fontSize: 13 },
  italic: { fontStyle: 'italic' },
  caption: { paddingTop: 5 },
  more: { alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  story: { flexDirection: 'row', gap: 14, paddingVertical: 12 },
  storyText: { gap: 3 },
  largeThumbnail: { width: 84, height: 84, borderRadius: 14 },
  sideways: { alignItems: 'flex-start' },
  tabs: { gap: 6 },
  pasteRoom: { paddingRight: 42 },
  paste: { position: 'absolute', right: 13, top: 0, bottom: 0, justifyContent: 'center' },
  hidden: { opacity: 0 },
  strike: { textDecorationLine: 'line-through' },
  box: { borderRadius: 14, padding: 12, gap: 6 },
  gridRow: { flexDirection: 'row', alignItems: 'flex-start' },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 9, paddingHorizontal: 7, paddingVertical: 1.5 },
  badgeText: { fontSize: 11, lineHeight: 15 },
  statHead: { gap: 5 },
  thumbnail: { width: 40, height: 40, borderRadius: 9, overflow: 'hidden' },
  tick: { width: 21, height: 21, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  itemTrack: { marginTop: 6 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: { height: 34, paddingHorizontal: 13, justifyContent: 'center' },
  optionText: { fontSize: 13.5 },
  between: { justifyContent: 'space-between', gap: 10 },
  nudge: { width: 36, height: 34, alignItems: 'center', justifyContent: 'center' },
  amount: { minWidth: 34 },
  fieldLines: { flex: 1, textAlignVertical: 'top' },
  grow: { flex: 1 },
  shrink: { flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  picture: { width: '100%', overflow: 'hidden' },
  cornered: { borderRadius: 14 },
  round: { width: 56, borderRadius: 28 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', gap: 6, minWidth: 40, height: 36, paddingHorizontal: 14 },
  buttonText: { fontSize: 14, flexShrink: 1 },
  waiting: { opacity: 0.5 },
  link: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5 },
  inputBox: { gap: 4, alignSelf: 'stretch' },
  field: { height: 40, paddingHorizontal: 14, justifyContent: 'center' },
  fieldText: { fontSize: 15, paddingVertical: 0 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', alignSelf: 'stretch' },
  fill: { height: 6, borderRadius: 3 },
  divider: { height: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
});
