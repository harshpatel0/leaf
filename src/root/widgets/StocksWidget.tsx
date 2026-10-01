import { ArrowDown, ArrowUp, Plus, Search, TrendingUp, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

import { PageId } from '@/consts/pages';
import type { RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { SETTLE_DELAY } from '@/root/settleDelay';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { changeOf, fetchQuote, formatPrice, searchSymbols, type Quote, type SymbolMatch } from '@/root/widgets/stocks/api';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

interface StocksData {
  /** Yahoo symbols, in order: AAPL, ^GSPC, BTC-USD, VOD.L… */
  symbols?: string[];
  quotes?: Record<string, Quote>;
  checkedAt?: number;
}

const DEFAULT_SYMBOLS = ['^GSPC', 'AAPL', 'BTC-USD'];
/** On screen: refresh each minute (quotes are often delayed anyway). */
const REFRESH_MS = 60_000;
const COLLAPSED_ROWS = 2;

/**
 * Stock ticker: your symbols with price, today's change and a sparkline of
 * the day. Refreshes each minute while Root is showing; the pin and summary
 * use the last prices.
 */
function StocksBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as StocksData;
  const symbols = data.symbols ?? DEFAULT_SYMBOLS;
  const colors = useColors();
  const fonts = useFontFamily();
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  const appActive = useAppActive();
  const [error, setError] = useState<string | null>(null);
  const updateRef = useRef(update);
  const dataRef = useRef(data);
  useEffect(() => {
    updateRef.current = update;
    dataRef.current = data;
  });

  const key = symbols.join(',');
  useEffect(() => {
    if (!(appActive && (onRoot || fullscreen)) || !key) return;
    let cancelled = false;
    const refresh = async () => {
      const list = key.split(',');
      const results = await Promise.allSettled(list.map((symbol) => fetchQuote(symbol)));
      if (cancelled) return;
      const quotes = { ...(dataRef.current.quotes ?? {}) };
      let ok = 0;
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') {
          quotes[list[i]] = r.value;
          ok += 1;
        }
      });
      setError(ok === 0 ? 'Couldn’t reach market data' : null);
      if (ok > 0) updateRef.current({ quotes, checkedAt: Date.now() });
    };
    const fresh = dataRef.current.checkedAt && Date.now() - dataRef.current.checkedAt < REFRESH_MS;
    // A beat after landing, so the cards' first fetches don't all fire in the settle frame.
    const first = fresh ? null : setTimeout(() => void refresh(), SETTLE_DELAY.stocks);
    const id = setInterval(refresh, REFRESH_MS);
    return () => {
      cancelled = true;
      if (first) clearTimeout(first);
      clearInterval(id);
    };
  }, [key, appActive, onRoot, fullscreen]);

  const shown = expanded || fullscreen ? symbols : symbols.slice(0, COLLAPSED_ROWS);

  return (
    <View style={styles.gap}>
      {header}
      {symbols.length === 0 ? (
        <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          No symbols yet - add some in the card’s settings.
        </Text>
      ) : (
        shown.map((symbol) => <QuoteRow key={symbol} symbol={symbol} quote={data.quotes?.[symbol]} big={fullscreen} />)
      )}
      {expanded || fullscreen ? (
        <Text style={[styles.note, { color: error ? colors.danger : colors.textFaint, fontFamily: fonts.regular }]}>
          {error ?? 'Market data via Yahoo Finance · may be delayed'}
        </Text>
      ) : null}
    </View>
  );
}

function QuoteRow({ symbol, quote, big }: { symbol: string; quote: Quote | undefined; big: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (!quote) {
    return (
      <View style={styles.row}>
        <Text style={[styles.symbol, { color: colors.text, fontFamily: fonts.bold }]}>{symbol}</Text>
        <View style={styles.fill} />
        <ActivityIndicator color={colors.textFaint} />
      </View>
    );
  }
  const { value, percent } = changeOf(quote);
  const up = value >= 0;
  const tone = up ? colors.accent : colors.danger;
  return (
    <View style={styles.row}>
      <View style={styles.nameCol}>
        <Text style={[styles.symbol, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
          {quote.symbol.replace(/^\^/, '')}
        </Text>
        <Text style={[styles.name, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
          {quote.name}
        </Text>
      </View>
      <Sparkline points={quote.points} base={quote.previousClose} color={tone} width={big ? 110 : 72} />
      <View style={styles.priceCol}>
        <Text style={[styles.price, { color: colors.text, fontFamily: fonts.semibold }]}>{formatPrice(quote.price, quote.currency)}</Text>
        <View style={styles.change}>
          {up ? <ArrowUp size={12} color={tone} strokeWidth={3} /> : <ArrowDown size={12} color={tone} strokeWidth={3} />}
          <Text style={[styles.changeText, { color: tone, fontFamily: fonts.semibold }]}>{Math.abs(percent).toFixed(2)}%</Text>
        </View>
      </View>
    </View>
  );
}

/** Today's price line, with yesterday's close as a faint dashed baseline. */
function Sparkline({ points, base, color, width }: { points: number[]; base: number; color: string; width: number }) {
  const colors = useColors();
  const height = 30;
  const line = useMemo(() => {
    if (points.length < 2) return null;
    const min = Math.min(base, ...points);
    const max = Math.max(base, ...points);
    const span = max - min || 1;
    const y = (v: number) => height - 2 - ((v - min) / span) * (height - 4);
    const coords = points.map((v, i) => `${((i / (points.length - 1)) * width).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    return { coords, baseY: y(base) };
  }, [points, base, width]);
  if (!line) return <View style={{ width, height }} />;
  return (
    <Svg width={width} height={height}>
      <Polyline points={`0,${line.baseY} ${width},${line.baseY}`} stroke={colors.borderStrong} strokeWidth={1} strokeDasharray="3 3" fill="none" />
      <Polyline points={line.coords} stroke={color} strokeWidth={1.8} fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

/** Your symbols (move / remove) and a search to add more. */
function StocksSettings({ card, update, expanded }: WidgetSettingsProps) {
  const data = card.data as StocksData;
  const symbols = data.symbols ?? DEFAULT_SYMBOLS;
  const colors = useColors();
  const fonts = useFontFamily();
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<SymbolMatch[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setSearching(true);
      searchSymbols(q)
        .then((list) => !cancelled && setMatches(list.slice(0, expanded ? 8 : 4)))
        .catch(() => {})
        .finally(() => !cancelled && setSearching(false));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, expanded]);

  const move = (index: number, by: number) => {
    const next = [...symbols];
    const [s] = next.splice(index, 1);
    next.splice(index + by, 0, s);
    update({ symbols: next });
  };

  return (
    <>
      {symbols.map((symbol, index) => (
        <SettingRow key={symbol} label={symbol.replace(/^\^/, '')}>
          <SmallButton disabled={index === 0} onPress={() => move(index, -1)}>
            <ArrowUp size={16} color={colors.text} />
          </SmallButton>
          <SmallButton disabled={index === symbols.length - 1} onPress={() => move(index, 1)}>
            <ArrowDown size={16} color={colors.text} />
          </SmallButton>
          <SmallButton onPress={() => update({ symbols: symbols.filter((s) => s !== symbol) })}>
            <X size={16} color={colors.text} />
          </SmallButton>
        </SettingRow>
      ))}
      <Surface material="inset" radius={22} style={styles.search}>
        <Search size={16} color={colors.textFaint} />
        <TextInput
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            if (!text.trim()) setMatches([]);
          }}
          placeholder="Add a stock, index or crypto"
          placeholderTextColor={colors.textFaint}
          autoCorrect={false}
          style={[styles.searchInput, { color: colors.text, fontFamily: fonts.regular }]}
        />
        {searching ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
      </Surface>
      {matches.map((m) => {
        const added = symbols.includes(m.symbol);
        return (
          <Pressable
            key={m.symbol}
            disabled={added}
            onPress={() => {
              haptics.tick();
              update({ symbols: [...symbols, m.symbol] });
              setQuery('');
              setMatches([]);
            }}
            style={styles.match}
          >
            <Plus size={16} color={added ? colors.textFaint : colors.accent} />
            <Text style={[styles.matchText, { color: added ? colors.textFaint : colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
              {m.symbol}
              <Text style={{ color: colors.textFaint, fontFamily: fonts.regular }}>
                {'  '}
                {m.name}
                {m.exchange ? ` · ${m.exchange}` : ''}
              </Text>
            </Text>
          </Pressable>
        );
      })}
    </>
  );
}

export const stocksWidget: WidgetDefinition = {
  polls: true,
  type: 'stocks',
  name: 'Stocks',
  Icon: TrendingUp,
  title: () => 'Stocks',
  Body: StocksBody,
  Settings: StocksSettings,
  summary: (card: RootCard) => {
    const data = card.data as StocksData;
    const symbols = data.symbols ?? DEFAULT_SYMBOLS;
    return (
      symbols
        .slice(0, 3)
        .map((symbol) => {
          const q = data.quotes?.[symbol];
          if (!q) return symbol.replace(/^\^/, '');
          const { percent } = changeOf(q);
          return `${symbol.replace(/^\^/, '')} ${percent >= 0 ? '+' : '−'}${Math.abs(percent).toFixed(1)}%`;
        })
        .join(' · ') || 'Add symbols'
    );
  },
};

const styles = StyleSheet.create({
  gap: {
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  fill: {
    flex: 1,
  },
  nameCol: {
    flex: 1,
    gap: 1,
  },
  symbol: {
    fontSize: 17,
  },
  name: {
    fontSize: 12,
  },
  priceCol: {
    alignItems: 'flex-end',
    minWidth: 84,
  },
  price: {
    fontSize: 16,
    fontVariant: ['tabular-nums'],
  },
  change: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  changeText: {
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
  note: {
    fontSize: 11,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
    marginTop: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  match: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  matchText: {
    flex: 1,
    fontSize: 15,
  },
});
