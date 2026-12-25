import { ArrowLeftRight, ArrowUpDown, ChevronDown } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import type { WidgetBodyProps, WidgetDefinition } from '@/root/types';
import { CurrencySheet } from '@/root/widgets/converter/CurrencySheet';
import { fetchRates, RATES_STALE_MS, type RateTable } from '@/root/widgets/converter/rates';
import {
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  convertUnits,
  DEFAULT_UNITS,
  UNITS,
  unitLabel,
  type ConverterCategory,
} from '@/root/widgets/converter/units';
import { ChipScroll } from '@/ui/ChipScroll';
import { OptionSheet, type SheetOption } from '@/ui/OptionSheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { formatNumber } from '@/utils/calc';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

interface ConverterData {
  category?: ConverterCategory;
  /** Chosen units per category, so switching back remembers them. */
  units?: Partial<Record<ConverterCategory, [string, string]>>;
  amount?: string;
  rates?: RateTable;
}

/** The amount typed: one comma is a decimal comma ("1,5"), but beside a point, or more than one, they group digits ("1,234.50"). */
function parseAmount(text: string): number {
  const groups = text.includes('.') || text.indexOf(',') !== text.lastIndexOf(',');
  return parseFloat(text.replace(/,/g, groups ? '' : '.'));
}

/**
 * Converter: currency (daily rates via Frankfurter) plus length, weight,
 * temperature, volume, speed and area. Type an amount, pick the two units,
 * swap with one tap.
 */
function ConverterBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as ConverterData;
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const category = data.category ?? 'currency';
  const [from, to] = data.units?.[category] ?? DEFAULT_UNITS[category];
  const amountText = data.amount ?? '1';
  const amount = parseAmount(amountText);
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  /** The currency whose rates couldn't be fetched. */
  const [failedFor, setFailedFor] = useState<string | null>(null);
  /** The currency being fetched: picking another starts its own fetch, and the late answer is dropped. */
  const inflight = useRef<string | null>(null);

  // Currency: keep rates for the "from" currency fresh.
  useEffect(() => {
    if (category !== 'currency' || inflight.current === from) return;
    const fresh = data.rates?.older && data.rates.base === from && now - data.rates.fetchedAt < RATES_STALE_MS;
    if (fresh) return;
    inflight.current = from;
    fetchRates(from)
      .then((rates) => {
        if (inflight.current !== from) return;
        setFailedFor(null);
        // `currencies`: names it used to keep, which Leaf has itself now.
        update({ rates, currencies: undefined });
      })
      .catch(() => inflight.current === from && setFailedFor(from))
      .finally(() => {
        if (inflight.current === from) inflight.current = null;
      });
    // `update` is recreated every render; category, base currency and staleness drive this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, from, data.rates?.base, data.rates?.fetchedAt, now]);

  const result = useMemo(() => {
    if (!Number.isFinite(amount)) return null;
    if (category === 'currency') {
      const rate = data.rates && data.rates.base === from ? data.rates.rates[to] : undefined;
      return rate === undefined ? null : amount * rate;
    }
    return convertUnits(category, amount, from, to);
  }, [amount, category, from, to, data.rates]);

  // With rates from before, their date says enough.
  const error = failedFor === from && result === null ? 'Couldn’t reach the rates service' : null;

  const setUnits = (next: [string, string]) => update({ units: { ...data.units, [category]: next } });

  const options: SheetOption<string>[] = useMemo(
    () => (category === 'currency' ? [] : UNITS[category].map((unit) => ({ value: unit.id, label: unit.label }))),
    [category],
  );
  const known = useMemo(() => Object.keys(data.rates?.rates ?? {}), [data.rates]);
  /** Both sides count: one's rate may be a day behind the other's. */
  const ratesDate = data.rates ? [from, to].map((code) => data.rates?.older?.[code] ?? data.rates?.date ?? '').sort()[0] : null;

  const picker = {
    visible: picking !== null,
    onClose: () => setPicking(null),
    title: picking === 'from' ? 'Convert from' : 'Convert to',
    selected: picking === 'from' ? from : to,
    onSelect: (value: string) => setUnits(picking === 'from' ? [value, to] : [from, value]),
  };

  const resultText = result === null ? '-' : formatNumber(result);

  if (!expanded && !fullscreen) {
    return (
      <View style={styles.gap}>
        {header}
        <Text style={[styles.collapsed, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {`${amountText} ${unitLabel(category, from)} = `}
          <Text style={{ color: colors.accentText, fontFamily: fonts.bold }}>{resultText}</Text>
          {` ${unitLabel(category, to)}`}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      {header}
      <ChipScroll contentContainerStyle={styles.chips}>
        {CATEGORY_ORDER.map((id) => {
          const selected = id === category;
          return (
            <PressableSurface
              key={id}
              material={selected ? 'accent' : 'inset'}
              radius={16}
              style={styles.chip}
              onPress={() => {
                haptics.step();
                update({ category: id });
              }}
            >
              <Text style={[styles.chipLabel, { color: selected ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                {CATEGORY_LABEL[id]}
              </Text>
            </PressableSurface>
          );
        })}
      </ChipScroll>

      <Surface material="inset" radius={18} style={styles.field}>
        <TextInput
          value={amountText}
          onChangeText={(text) => update({ amount: text.replace(/[^0-9.,-]/g, '') })}
          keyboardType="decimal-pad"
          selectTextOnFocus
          style={[styles.amount, { color: colors.text, fontFamily: fonts.bold }]}
        />
        <UnitButton label={unitLabel(category, from)} onPress={() => setPicking('from')} />
      </Surface>

      <View style={styles.swapRow}>
        <PressableSurface
          material="inset"
          radius={18}
          style={styles.swap}
          onPress={() => {
            haptics.step();
            setUnits([to, from]);
          }}
        >
          <ArrowUpDown size={18} color={colors.text} />
        </PressableSurface>
      </View>

      <Surface material="inset" radius={18} style={styles.field}>
        <Text style={[styles.amount, { color: colors.accentText, fontFamily: fonts.bold }]} numberOfLines={1} adjustsFontSizeToFit>
          {resultText}
        </Text>
        <UnitButton label={unitLabel(category, to)} onPress={() => setPicking('to')} />
      </Surface>

      {category === 'currency' ? (
        <Text style={[styles.note, { color: error ? colors.danger : colors.textFaint, fontFamily: fonts.regular }]}>
          {error ?? (ratesDate ? `Daily rates from Frankfurter, ${ratesDate}` : 'Loading rates…')}
        </Text>
      ) : null}

      {category === 'currency' ? <CurrencySheet known={known} {...picker} /> : <OptionSheet options={options} {...picker} />}
    </View>
  );
}

function UnitButton({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <PressableSurface material="tile" radius={14} style={styles.unit} onPress={onPress}>
      <Text style={[styles.unitLabel, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
        {label}
      </Text>
      <ChevronDown size={16} color={colors.textMuted} />
    </PressableSurface>
  );
}

export const converterWidget: WidgetDefinition = {
  type: 'converter',
  name: 'Converter',
  Icon: ArrowLeftRight,
  title: () => 'Converter',
  Body: ConverterBody,
  summary: (card: RootCard) => {
    const data = card.data as ConverterData;
    const category = data.category ?? 'currency';
    const [from, to] = data.units?.[category] ?? DEFAULT_UNITS[category];
    return `${CATEGORY_LABEL[category]}${GAP}${unitLabel(category, from)} → ${unitLabel(category, to)}`;
  },
};

const styles = StyleSheet.create({
  gap: {
    gap: 10,
  },
  collapsed: {
    fontSize: 15,
  },
  chips: {
    gap: 8,
  },
  chip: {
    height: 32,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  chipLabel: {
    fontSize: 13,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 60,
    paddingLeft: 18,
    paddingRight: 8,
  },
  amount: {
    flex: 1,
    fontSize: 26,
    paddingVertical: 0,
  },
  swapRow: {
    alignItems: 'center',
    marginVertical: -4,
  },
  swap: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 44,
    paddingHorizontal: 12,
    maxWidth: 170,
  },
  unitLabel: {
    fontSize: 14,
  },
  note: {
    fontSize: 11,
    textAlign: 'center',
  },
});
