import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Image } from 'expo-image';
import { ArrowDown, ArrowUp, Check, Plus, Search, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { answerFor, askFor, contextOf, newEvent, useAnswer } from '@/external/answers';
import { askOptions } from '@/external/ask';
import { isSaved, isShown, LIMITS, settingValue, settingValues, type CardInfo, type FieldValue, type Option, type SettingField } from '@/external/format';
import { useRemoteImage } from '@/external/images';
import { NamedIcon } from '@/external/NamedIcon';
import { openPage } from '@/external/places';
import { remoteData, type CardServer } from '@/external/store';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Chip, ChipRow, SettingRow, SmallButton, TextSetting } from '@/root/settingsParts';
import { Surface } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';

type Of<T extends SettingField['type']> = Extract<SettingField, { type: T }>;
type Choosing = Of<'choice' | 'many' | 'list'>;

interface Shared {
  card: RootCard;
  info: CardInfo;
  server: CardServer;
  /** Off while the card can't be asked for: what it would be asked is then left out. */
  reachable: boolean;
  /** Saves a setting, with what any new choices are called. */
  set: (key: string, value: FieldValue, named?: Option[]) => void;
  onDone?: () => void;
}

/** The settings a card from outside Leaf says it has, drawn like any other card's and saved by Leaf. */
export function SettingFields({ update, ...shared }: Omit<Shared, 'set'> & { update: (patch: Record<string, unknown>) => void }) {
  const { card, info } = shared;
  const data = remoteData(card);
  const saved = data.settings ?? {};
  const values = settingValues(info.settings, saved);
  const set: Shared['set'] = (key, value, named = []) =>
    update({
      settings: { ...saved, [key]: value },
      ...(named.length > 0 ? { labels: { ...data.labels, [key]: { ...data.labels?.[key], ...Object.fromEntries(named.map((option) => [option.value, option.label])) } } } : null),
    });
  return info.settings.filter((field) => isShown(field, info.settings, values)).map((field) => <Field key={field.key} field={field} {...shared} set={set} />);
}

function Field({ field, ...shared }: Shared & { field: SettingField }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (field.type === 'section') return <Text style={[styles.section, { color: colors.text, fontFamily: fonts.bold }]}>{field.label}</Text>;
  if (field.type === 'note') return <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>{field.label}</Text>;
  return (
    <View>
      <Control field={field} {...shared} />
      {field.help ? <Text style={[styles.help, { color: colors.textFaint, fontFamily: fonts.regular }]}>{field.help}</Text> : null}
    </View>
  );
}

function Control({ field, ...shared }: Shared & { field: Exclude<SettingField, Of<'section' | 'note'>> }) {
  const { card, set } = shared;
  const colors = useColors();
  const fonts = useFontFamily();
  const words = [styles.words, { color: colors.text, fontFamily: fonts.medium }];
  const value = isSaved(field) ? settingValue(field, remoteData(card).settings?.[field.key]) : '';
  const save = (next: FieldValue) => set(field.key, next);
  switch (field.type) {
    case 'switch':
      return <SwitchRow label={field.label} on={value === true} onChange={save} />;
    case 'text':
      // Changed from the card itself, it starts again with what it is now.
      return <TextSetting key={String(value)} label={field.label} value={String(value)} placeholder={field.placeholder} keyboard={KEYBOARD[field.keyboard]} onSave={save} />;
    case 'number': {
      const n = value as number;
      // Adding 0.1 again and again drifts off the round numbers.
      const step = (by: number) => Number((n + by).toFixed(6));
      const down = step(-field.step);
      const up = step(field.step);
      return (
        <SettingRow label={field.label}>
          <SmallButton disabled={field.min !== null && down < field.min} onPress={() => save(down)}>
            <Text style={words}>−</Text>
          </SmallButton>
          <Text style={words}>{`${n}${field.unit}`}</Text>
          <SmallButton disabled={field.max !== null && up > field.max} onPress={() => save(up)}>
            <Text style={words}>+</Text>
          </SmallButton>
        </SettingRow>
      );
    }
    case 'time':
    case 'date':
      return <Moment field={field} value={String(value)} onChange={save} />;
    case 'button':
      return <Action field={field} {...shared} />;
    case 'choice':
      return field.from === 'here' && field.options.length <= MOST_CHIPS ? (
        <ChipRow label={field.label}>
          {field.options.map((option) => (
            <Chip key={option.value} label={option.label} selected={option.value === value} onPress={() => save(option.value)} />
          ))}
        </ChipRow>
      ) : (
        <Pick field={field} chosen={value ? [String(value)] : []} {...shared} />
      );
    case 'many': {
      const chosen = value as string[];
      return field.from === 'here' && field.options.length <= MOST_CHIPS ? (
        <ChipRow label={field.label}>
          {field.options.map((option) => (
            <Chip key={option.value} label={option.label} selected={chosen.includes(option.value)} onPress={() => save(toggled(chosen, option.value))} />
          ))}
        </ChipRow>
      ) : (
        <Pick field={field} chosen={chosen} {...shared} />
      );
    }
    case 'list':
      return <Listed field={field} chosen={value as string[]} {...shared} />;
  }
}

const KEYBOARD = { text: 'default', number: 'decimal-pad', email: 'email-address', url: 'url' } as const;

/** More than this many are easier to read as a list. */
const MOST_CHIPS = 12;

const toggled = (chosen: string[], value: string) => (chosen.includes(value) ? chosen.filter((one) => one !== value) : [...chosen, value]);

const nameOf = (card: RootCard, field: Choosing, value: string): string =>
  field.options.find((option) => option.value === value)?.label ?? remoteData(card).labels?.[field.key]?.[value] ?? value;

export function SwitchRow({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <SettingRow label={label}>
      <SmallButton selected={on} onPress={() => onChange(!on)}>
        <Text style={[styles.words, { color: on ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{on ? 'On' : 'Off'}</Text>
      </SmallButton>
    </SettingRow>
  );
}

const two = (n: number) => String(n).padStart(2, '0');

function Moment({ field, value, onChange }: { field: Of<'time' | 'date'>; value: string; onChange: (value: string) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const isTime = field.type === 'time';
  /** Null while it isn't set. */
  const at = (): Date | null => {
    const parts = value.split(/[-:]/).map(Number);
    if (!value) return null;
    return isTime ? new Date(2000, 0, 1, parts[0], parts[1]) : new Date(parts[0], parts[1] - 1, parts[2]);
  };
  const set = at();
  const shown = !set ? 'Not set' : isTime ? formatClock(set.getTime()) : set.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const pick = () =>
    DateTimePickerAndroid.open({
      value: at() ?? new Date(),
      mode: field.type,
      onValueChange: (_event, date) => onChange(isTime ? `${two(date.getHours())}:${two(date.getMinutes())}` : `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`),
    });
  return (
    <SettingRow label={field.label}>
      <SmallButton onPress={pick}>
        <Text style={[styles.words, { color: set ? colors.text : colors.textMuted, fontFamily: fonts.medium }]}>{shown}</Text>
      </SmallButton>
      {set && !field.default ? (
        <SmallButton onPress={() => onChange('')}>
          <X size={15} color={colors.text} />
        </SmallButton>
      ) : null}
    </SettingRow>
  );
}

/** Tells the source, like a button on the card; or opens one of the card's pages. */
function Action({ field, card, reachable, onDone }: Shared & { field: Of<'button'> }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { sending } = useAnswer(card.id);
  const { tap, confirm, danger } = field;
  const busy = !!sending && !!tap.action && sending.action === tap.action;
  // Settings that stand on their own have no card behind them to show a page on.
  if (tap.open && !onDone) return null;
  const run = async () => {
    haptics.step();
    if (tap.open) {
      openPage(card.id, tap.open, true);
      return onDone?.();
    }
    const event = newEvent(tap.action ?? '', tap.value, {});
    await askFor(card.id, null, event);
    if (answerFor(card.id).unsent?.id === event.id) toast('That didn’t go through. The card can try it again.');
  };
  const press = () =>
    confirm
      ? Alert.alert(field.label, confirm, [
          { text: 'Cancel', style: 'cancel' },
          { text: field.text, style: danger ? 'destructive' : 'default', onPress: () => void run() },
        ])
      : void run();
  return (
    <SettingRow label={field.label}>
      <SmallButton disabled={!reachable || !!sending} onPress={press}>
        {busy ? <ActivityIndicator size="small" color={colors.textMuted} /> : <Text style={[styles.words, { color: danger ? colors.danger : colors.text, fontFamily: fonts.medium }]}>{field.text}</Text>}
      </SmallButton>
    </SettingRow>
  );
}

const TYPING_MS = 400;

/** What there is to choose from: the field's own, or what the source says for the other settings or for what's typed. */
function useChoices({ card, info, server, reachable }: Shared, field: Choosing, typed: string, on: boolean) {
  const query = field.from === 'search' ? typed.trim() : '';
  const context = contextOf(card, info);
  // Its own value doesn't change what there is to choose from.
  const { [field.key]: _own, ...others } = context.settings;
  const wanted = JSON.stringify([field.key, query, others]);
  const [got, setGot] = useState<{ wanted: string; options: Option[]; message: string | null }>();
  const asks = on && reachable && field.from !== 'here' && (field.from === 'ask' || query !== '');
  const known = got?.wanted === wanted;
  useEffect(() => {
    if (!asks || known) return;
    let gone = false;
    const timer = setTimeout(
      () =>
        void askOptions(server.url, info.kind, context, field.key, query).then(
          (answer) => !gone && setGot({ wanted, ...answer }),
          (e: unknown) => !gone && setGot({ wanted, options: [], message: e instanceof Error ? e.message : 'That couldn’t be looked up.' }),
        ),
      query ? TYPING_MS : 0,
    );
    return () => {
      gone = true;
      clearTimeout(timer);
    };
    // `wanted` has everything of `context` that matters here in it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asks, known, wanted, server.url, info.kind]);
  if (!asks) return { options: field.options, message: null, waiting: false };
  // While the next ones come, the last stay up, so the list doesn't jump.
  return { options: got?.options ?? [], message: known && got.options.length === 0 ? (got.message ?? 'Nothing found.') : null, waiting: !known };
}

/** One, or several, from a list that's opened when it's wanted. */
function Pick({ field, chosen, ...shared }: Shared & { field: Of<'choice' | 'many'>; chosen: string[] }) {
  const { card, set } = shared;
  const colors = useColors();
  const fonts = useFontFamily();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const choices = useChoices(shared, field, typed, open);
  const names = chosen.map((value) => nameOf(card, field, value));
  const now = names.length === 0 ? 'None' : names.length > 2 ? `${names.length} chosen` : names.join(', ');
  const pick = (option: Option) => {
    haptics.step();
    if (field.type === 'many') return set(field.key, toggled(chosen, option.value), [option]);
    set(field.key, option.value, [option]);
    setOpen(false);
    setTyped('');
  };
  return (
    <>
      <SettingRow label={`${field.label} · ${now}`}>
        <SmallButton selected={open} onPress={() => setOpen(!open)}>
          <Text style={[styles.words, { color: open ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{open ? 'Done' : 'Change'}</Text>
        </SmallButton>
      </SettingRow>
      {open ? (
        <>
          {/* What's chosen can be taken off again, wherever the search has got to. */}
          {field.type === 'many' && field.from === 'search'
            ? chosen.map((value) => <Choice key={value} server={shared.server.url} option={{ value, label: nameOf(card, field, value) }} mark="on" onPress={() => set(field.key, toggled(chosen, value))} />)
            : null}
          {field.from === 'search' ? <Typing value={typed} onChange={setTyped} placeholder={field.placeholder || 'Search'} waiting={choices.waiting} /> : null}
          <Found {...choices} showWaiting={field.from === 'ask'} />
          {choices.options.map((option) => (
            <Choice key={option.value} server={shared.server.url} option={option} mark={chosen.includes(option.value) ? 'on' : 'off'} onPress={() => pick(option)} />
          ))}
        </>
      ) : null}
    </>
  );
}

/** A list of your own: put in order, taken from, and added to by searching, typing, or from what's suggested. */
function Listed({ field, chosen, ...shared }: Shared & { field: Of<'list'>; chosen: string[] }) {
  const { card, set } = shared;
  const colors = useColors();
  const [typed, setTyped] = useState('');
  const [adding, setAdding] = useState(false);
  const fonts = useFontFamily();
  const full = chosen.length >= field.most;
  const searches = field.from === 'search';
  const choices = useChoices(shared, field, typed, adding && !full);
  const save = (next: string[], named?: Option[]) => {
    haptics.step();
    set(field.key, next, named);
  };
  const move = (from: number, by: number) => {
    const next = [...chosen];
    next.splice(from + by, 0, ...next.splice(from, 1));
    save(next);
  };
  const add = (option: Option) => {
    if (chosen.includes(option.value)) return;
    save([...chosen, option.value], [option]);
    setTyped('');
  };
  const own = typed.trim();
  const others = choices.options.filter((option) => !chosen.includes(option.value));
  return (
    <>
      <SettingRow label={chosen.length > 0 ? field.label : `${field.label} · None yet`}>
        {full ? (
          <Text style={[styles.words, { color: colors.textMuted, fontFamily: fonts.regular }]}>{`${field.most} is the most`}</Text>
        ) : (
          <SmallButton selected={adding} onPress={() => setAdding(!adding)}>
            <Text style={[styles.words, { color: adding ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{adding ? 'Done' : 'Add'}</Text>
          </SmallButton>
        )}
      </SettingRow>
      {chosen.map((value, i) => (
        <SettingRow key={value} label={nameOf(card, field, value)}>
          <SmallButton disabled={i === 0} onPress={() => move(i, -1)}>
            <ArrowUp size={16} color={colors.text} />
          </SmallButton>
          <SmallButton disabled={i === chosen.length - 1} onPress={() => move(i, 1)}>
            <ArrowDown size={16} color={colors.text} />
          </SmallButton>
          <SmallButton onPress={() => save(chosen.filter((one) => one !== value))}>
            <X size={16} color={colors.text} />
          </SmallButton>
        </SettingRow>
      ))}
      {adding && !full ? (
        <>
          {searches || field.typed ? (
            <Typing
              value={typed}
              onChange={setTyped}
              placeholder={field.placeholder || (searches ? 'Search' : 'Add your own')}
              waiting={searches && choices.waiting}
              onAdd={field.typed && own ? () => add({ value: own, label: own }) : undefined}
            />
          ) : null}
          <Found {...choices} showWaiting={field.from === 'ask'} />
          {others.map((option) => (
            <Choice key={option.value} server={shared.server.url} option={option} mark="add" onPress={() => add(option)} />
          ))}
        </>
      ) : null}
    </>
  );
}

function Found({ message, waiting, showWaiting }: { message: string | null; waiting: boolean; showWaiting: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (message) return <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>{message}</Text>;
  return waiting && showWaiting ? <ActivityIndicator size="small" color={colors.textMuted} style={styles.waiting} /> : null;
}

function Typing({ value, onChange, placeholder, waiting, onAdd }: { value: string; onChange: (text: string) => void; placeholder: string; waiting: boolean; onAdd?: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Surface material="inset" radius={20} style={styles.typing}>
      <Search size={15} color={colors.textFaint} />
      <TextInput
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onAdd}
        maxLength={LIMITS.text}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
        accessibilityLabel={placeholder}
        style={[styles.typed, { color: colors.text, fontFamily: fonts.medium }]}
      />
      {waiting ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
      {onAdd ? (
        <Pressable onPress={onAdd} hitSlop={10} accessibilityRole="button" accessibilityLabel="Add">
          <Plus size={18} color={colors.accentText} />
        </Pressable>
      ) : null}
    </Surface>
  );
}

function Choice({ server, option, mark, onPress }: { server: string; option: Option; mark: 'on' | 'off' | 'add'; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: mark === 'on' }} style={styles.choice}>
      {option.image ? <Picture server={server} src={option.image} /> : option.icon ? <NamedIcon name={option.icon} size={17} color={colors.textMuted} /> : null}
      <View style={styles.fill}>
        <Text style={[styles.name, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
          {option.label}
        </Text>
        {option.detail ? (
          <Text style={[styles.detail, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
            {option.detail}
          </Text>
        ) : null}
      </View>
      {mark === 'on' ? <Check size={17} color={colors.accentText} strokeWidth={2.6} /> : mark === 'add' ? <Plus size={17} color={colors.accentText} /> : null}
    </Pressable>
  );
}

function Picture({ server, src }: { server: string; src: string }) {
  const uri = useRemoteImage(server, src, true);
  return <View style={styles.picture}>{uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  words: { fontSize: 13 },
  section: { fontSize: 15, paddingTop: 18, paddingBottom: 8 },
  note: { fontSize: 13, lineHeight: 18, paddingVertical: 8 },
  help: { fontSize: 12, lineHeight: 16, paddingBottom: 10 },
  typing: { flexDirection: 'row', alignItems: 'center', gap: 9, height: 40, paddingHorizontal: 14, marginVertical: 6 },
  typed: { flex: 1, fontSize: 14, paddingVertical: 0 },
  waiting: { alignSelf: 'flex-start', paddingVertical: 8 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 42, paddingVertical: 5, paddingHorizontal: 4 },
  name: { fontSize: 14 },
  detail: { fontSize: 12 },
  picture: { width: 24, height: 24 },
});
