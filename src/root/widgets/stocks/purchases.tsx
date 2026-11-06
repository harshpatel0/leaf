import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { CalendarClock } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Chip } from '@/root/settingsParts';
import { formatPrice, type Quote } from '@/root/widgets/stocks/api';
import { ChipScroll } from '@/ui/ChipScroll';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';

/** One purchase: how many, the price per share, and when. A stock can have several (you added more later). */
export interface Lot {
  shares: number;
  price: number;
  /** Epoch ms. */
  at: number;
}

/** Saved holdings are a list of lots (the first version stored a single lot). */
export function lotsOf(raw: Lot | Lot[] | undefined): Lot[] {
  return Array.isArray(raw) ? raw : raw ? [raw] : [];
}

/** What you hold across a stock's lots: shares, what you paid, average price. */
export function positionOf(lots: Lot[]) {
  const shares = lots.reduce((n, l) => n + l.shares, 0);
  const cost = lots.reduce((n, l) => n + l.shares * l.price, 0);
  return { shares, cost, average: shares ? cost / shares : 0 };
}

/** "14 Mar 2026, 9:30 am" - the time follows the phone's clock setting. */
export function formatWhen(ms: number): string {
  return `${new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}, ${formatClock(ms)}`;
}

/** Day first, then time of day, in the system pickers (they follow the phone's 12/24-hour setting). */
function pickWhen(current: number, done: (ms: number) => void) {
  DateTimePickerAndroid.open({
    value: new Date(current),
    mode: 'date',
    maximumDate: new Date(),
    onValueChange: (_e, day) => {
      DateTimePickerAndroid.open({
        value: day,
        mode: 'time',
        onValueChange: (_t, date) => done(date.getTime()),
      });
    },
  });
}

interface Props {
  visible: boolean;
  onClose: () => void;
  /** The card's stocks, to choose from. */
  symbols: string[];
  /** The one it opens on. */
  symbol: string | null;
  quotes: Record<string, Quote> | undefined;
  onSave: (symbol: string, lot: Lot) => void;
}

/**
 * Bottom sheet for recording a purchase: pick the stock, say how many and the price you paid
 * (or use today's), and when. Opens set to now. Mount it with a `key` so each opening starts fresh.
 */
export function PurchaseSheet({ visible, onClose, symbols, symbol, quotes, onSave }: Props) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [picked, setPicked] = useState(symbol ?? symbols[0] ?? '');
  const [shares, setShares] = useState('');
  const [price, setPrice] = useState('');
  const [when, setWhen] = useState(() => Date.now());
  const quote = quotes?.[picked];
  const s = parseFloat(shares);
  const p = parseFloat(price);
  const valid = !!picked && s > 0 && p >= 0 && price.trim() !== '';

  const field = (value: string, set: (t: string) => void, placeholder: string) => (
    <Surface material="inset" radius={22} style={styles.field}>
      <TextInput
        value={value}
        onChangeText={set}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        keyboardType="decimal-pad"
        style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
      />
    </Surface>
  );

  return (
    <Sheet visible={visible} onClose={onClose} title="Add a purchase">
      <View style={styles.body}>
        <Text style={[styles.label, { color: colors.textFaint, fontFamily: fonts.bold }]}>STOCK</Text>
        <ChipScroll contentContainerStyle={styles.chips}>
          {symbols.map((sym) => (
            <Chip key={sym} label={sym.replace(/^\^/, '')} selected={sym === picked} onPress={() => setPicked(sym)} />
          ))}
        </ChipScroll>

        <Text style={[styles.label, { color: colors.textFaint, fontFamily: fonts.bold }]}>HOW MANY DID YOU BUY?</Text>
        {field(shares, setShares, 'Number of shares')}

        <Text style={[styles.label, { color: colors.textFaint, fontFamily: fonts.bold }]}>PRICE YOU PAID EACH</Text>
        {field(price, setPrice, 'Price per share')}
        {quote ? <Chip label={`Use today’s price · ${formatPrice(quote.price, quote.currency)}`} onPress={() => setPrice(String(quote.price))} /> : null}

        <Text style={[styles.label, { color: colors.textFaint, fontFamily: fonts.bold }]}>WHEN</Text>
        <PressableSurface material="inset" radius={22} style={styles.when} onPress={() => pickWhen(when, setWhen)}>
          <CalendarClock size={18} color={colors.accent} />
          <Text style={[styles.input, { color: colors.text, fontFamily: fonts.medium }]}>{formatWhen(when)}</Text>
        </PressableSurface>

        <PressableSurface
          material="accent"
          radius={22}
          style={[styles.save, !valid && styles.disabled]}
          onPress={() => {
            if (!valid) return;
            haptics.step();
            onSave(picked, { shares: s, price: p, at: when });
            onClose();
          }}
        >
          <Text style={[styles.saveLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Save purchase</Text>
        </PressableSurface>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 8, paddingHorizontal: 20, paddingTop: 8 },
  label: { fontSize: 11, marginTop: 6 },
  chips: { gap: 6 },
  field: { height: 46, paddingHorizontal: 16, justifyContent: 'center' },
  input: { flex: 1, fontSize: 15, paddingVertical: 0 },
  when: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingHorizontal: 16 },
  save: { height: 48, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  saveLabel: { fontSize: 15 },
  disabled: { opacity: 0.4 },
});
