import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { ExternalLink } from 'lucide-react-native';
import { createContext, useContext, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, TextInput, View, type TextStyle, type ViewStyle } from 'react-native';

import type { ColorPalette } from '@/consts/colors';
import { hostOf } from '@/external/address';
import { LIMITS, type Align, type CardEvent, type Gap, type Keyboard, type ListItem, type Part, type SettingValue, type Size, type Tap, type TextStyleName, type Tone } from '@/external/format';
import { NamedIcon } from '@/external/NamedIcon';
import { useRemoteImage } from '@/external/images';
import { useColors, useIsLightTheme } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow, useNowSeconds } from '@/hooks/useNow';
import { ProgressFill } from '@/ui/ProgressFill';
import { PressableSurface, Surface } from '@/ui/Surface';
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
  else if (part.type === 'column' || part.type === 'row') for (const child of part.children) inputsIn(child, out);
  return out;
}

/** Draws a card's body. Remount it (a new `key`) to clear what's been typed. */
export function CardParts({
  body,
  server,
  live,
  sending,
  onEvent,
}: {
  body: Part;
  server: string;
  live: boolean;
  sending?: CardEvent;
  onEvent: ((action: string, value: SettingValue | null, inputs: Record<string, string>) => void) | null;
}) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const send = onEvent
    ? (tap: Tap) => {
        haptics.step();
        const inputs = inputsIn(body);
        for (const id of Object.keys(inputs)) inputs[id] = typed[id] ?? inputs[id];
        onEvent(tap.action, tap.value, inputs);
      }
    : null;
  return (
    <Context.Provider value={{ server, live, sending, send, typed, type: (id, text) => setTyped((now) => ({ ...now, [id]: text })) }}>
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
  const font = { big: fonts.heavy, title: fonts.semibold, body: fonts.regular, small: fonts.regular }[style];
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
      return <View style={{ gap: GAP[part.gap], alignItems: CROSS[part.align] }}>{part.children.map((child) => <PartView key={child.key} part={child} />)}</View>;
    case 'row':
      return (
        <View style={[styles.row, { gap: GAP[part.gap], justifyContent: MAIN[part.align] }, part.wrap && styles.wrap]}>
          {part.children.map((child) => (
            // Long text gives way to what's beside it instead of pushing it off the card.
            <View key={child.key} style={child.grow ? styles.grow : styles.shrink}>
              <PartBody part={child} />
            </View>
          ))}
        </View>
      );
    case 'text':
      return <PlainText text={part.text} style={part.style} tone={part.tone} lines={part.lines} />;
    case 'icon':
      return <NamedIcon name={part.name} size={ICON_SIZE[part.size]} color={toneColor(part.tone, colors, light)} />;
    case 'image':
      return <Picture part={part} />;
    case 'list':
      return (
        <View>
          {part.items.map((item, i) => (
            <Item key={i} item={item} first={i === 0} />
          ))}
        </View>
      );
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

function PlainText({ text, style, tone, lines }: { text: string; style: TextStyleName; tone: Tone; lines?: number | null }) {
  const textStyle = useTextStyle(style, tone);
  return (
    <Text style={textStyle} numberOfLines={lines ?? undefined}>
      {text}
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
    <View style={[styles.picture, shape, { aspectRatio: part.ratio, backgroundColor: uri ? undefined : colors.border }]}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={part.alt} /> : null}
    </View>
  );
}

/** Whether this tap is the one on its way, and whether it can be tapped at all. */
function useTap(tap: Tap | null) {
  const { sending, send } = useParts();
  const busy = !!tap && !!sending && sending.action === tap.action && sending.value === tap.value;
  return { busy, off: !tap || !send || !!sending, send };
}

function Item({ item, first }: { item: ListItem; first: boolean }) {
  const colors = useColors();
  const { busy, off, send } = useTap(item.tap);
  return (
    <Pressable
      disabled={off}
      accessibilityRole={item.tap ? 'button' : undefined}
      onPress={() => item.tap && send?.(item.tap)}
      style={[styles.item, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
    >
      {item.icon ? <NamedIcon name={item.icon} size={18} color={colors.textMuted} /> : null}
      <View style={styles.grow}>
        <PlainText text={item.title} style="body" tone="normal" />
        {item.detail ? <PlainText text={item.detail} style="small" tone="muted" /> : null}
      </View>
      {busy ? <ActivityIndicator size="small" color={colors.textMuted} /> : item.trailing ? <PlainText text={item.trailing} style="small" tone="muted" /> : null}
    </Pressable>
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
      style={[styles.button, off && !busy && styles.waiting]}
    >
      {busy ? <ActivityIndicator size="small" color={ink} /> : part.icon ? <NamedIcon name={part.icon} size={15} color={ink} /> : null}
      {part.text ? (
        <Text style={[styles.buttonText, { color: ink, fontFamily: fonts.semibold }]} numberOfLines={1}>
          {part.text}
        </Text>
      ) : null}
    </PressableSurface>
  );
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
      onPress={() =>
        // What the link says is up to the server, so where it really goes is shown first.
        Alert.alert(`Open ${hostOf(url)}?`, url, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open', onPress: () => void Linking.openURL(url).catch(() => {}) },
        ])
      }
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
  return (
    <View style={styles.inputBox}>
      {part.label ? <PlainText text={part.label} style="small" tone="muted" /> : null}
      <Surface material="inset" radius={17} style={styles.field}>
        <TextInput
          value={typed[part.id] ?? part.value}
          onChangeText={(text) => type(part.id, text)}
          onSubmitEditing={() => !off && part.tap && send?.(part.tap)}
          editable={!!send}
          maxLength={LIMITS.text}
          placeholder={part.placeholder}
          placeholderTextColor={colors.textFaint}
          keyboardType={KEYBOARD[part.keyboard]}
          autoCapitalize={part.keyboard === 'text' ? 'sentences' : 'none'}
          returnKeyType={part.tap ? 'send' : 'done'}
          accessibilityLabel={part.label ?? part.placeholder}
          style={[styles.fieldText, { color: colors.text, fontFamily: fonts.medium }]}
        />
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
