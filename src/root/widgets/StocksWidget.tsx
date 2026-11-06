import { ArrowDown, ArrowUp, Plus, Moon, ShoppingBag, Sun, Sunset, Search, TrendingUp, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

import { PageId } from '@/consts/pages';
import type { RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { SETTLE_DELAY } from '@/root/settleDelay';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { Chip, SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import {
  changeFrom,
  changeOf,
  fetchQuote,
  fetchSeries,
  formatPrice,
  formatVolume,
  marketPhase,
  RANGES,
  searchSymbols,
  type Quote,
  type RangeKey,
  type Series,
  type SymbolMatch,
} from '@/root/widgets/stocks/api';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

interface StocksData {
  /** Yahoo symbols, in order: AAPL, ^GSPC, BTC-USD, VOD.L… */
  symbols?: string[];
  quotes?: Record<string, Quote>;
  checkedAt?: number;
  /** What you bought, by symbol: shares, price paid per share, and when. */
  holdings?: Record<string, Holding>;
}

interface Holding {
  shares: number;
  price: number;
  /** Epoch ms. */
  at: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
function formatWhen(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** "2026-03-14 09:30" (or just a date) -> epoch ms, or null. */
function parseWhen(text: string): number | null {
  const ms = new Date(text.trim().replace(' ', 'T')).getTime();
  return Number.isFinite(ms) ? ms : null;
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
function StocksBody({ card, expanded, fullscreen, narrow, header, update }: WidgetBodyProps) {
  const data = card.data as StocksData;
  const symbols = data.symbols ?? DEFAULT_SYMBOLS;
  const colors = useColors();
  const fonts = useFontFamily();
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  const appActive = useAppActive();
  const [error, setError] = useState<string | null>(null);
  // The symbol whose details are open (tap a row once the card is open).
  const [picked, setPicked] = useState<string | null>(null);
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
        shown.map((symbol) => {
          const quote = data.quotes?.[symbol];
          const showing = (expanded || fullscreen) && picked === symbol && !!quote;
          return (
            <View key={symbol} style={styles.gap}>
              <QuoteRow
                symbol={symbol}
                quote={quote}
                big={fullscreen}
                narrow={narrow}
                open={expanded || fullscreen}
                selected={showing}
                onPress={() => {
                  haptics.step();
                  setPicked(picked === symbol ? null : symbol);
                }}
              />
              {showing && quote ? <QuoteDetail quote={quote} narrow={narrow} holding={data.holdings?.[symbol]} /> : null}
            </View>
          );
        })
      )}
      {expanded || fullscreen ? (
        <Text style={[styles.note, { color: error ? colors.danger : colors.textFaint, fontFamily: fonts.regular }]}>
          {error ?? 'Tap a stock for its chart and details · Yahoo Finance, may be delayed'}
        </Text>
      ) : null}
    </View>
  );
}

function QuoteRow({ symbol, quote, big, narrow, open, selected, onPress }: { symbol: string; quote: Quote | undefined; big: boolean; narrow: boolean; open: boolean; selected: boolean; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [chartWidth, setChartWidth] = useState(0);
  const now = useNow();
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
  if (narrow) {
    // Half width: each stock is its own block - symbol and the day's change, the price big, the line across the bottom.
    return (
      <Pressable style={styles.blockNarrow} disabled={!open} onPress={onPress}>
        <View style={styles.blockTop}>
          <Text style={[styles.symbol, styles.symbolNarrow, { color: selected ? colors.accentText : colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
            {quote.symbol.replace(/^\^/, '')}
          </Text>
          <MarketIcon quote={quote} now={now} />
          <View style={styles.change}>
            {up ? <ArrowUp size={11} color={tone} strokeWidth={3} /> : <ArrowDown size={11} color={tone} strokeWidth={3} />}
            <Text style={[styles.changeText, { color: tone, fontFamily: fonts.semibold }]}>{Math.abs(percent).toFixed(2)}%</Text>
          </View>
        </View>
        <Text style={[styles.price, styles.priceNarrow, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1} adjustsFontSizeToFit>
          {formatPrice(quote.price, quote.currency)}
        </Text>
        <View onLayout={(e: LayoutChangeEvent) => setChartWidth(Math.floor(e.nativeEvent.layout.width))}>
          {chartWidth > 0 ? <Sparkline points={quote.points} base={quote.previousClose} color={tone} width={chartWidth} height={26} /> : <View style={{ height: 26 }} />}
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable style={styles.row} disabled={!open} onPress={onPress}>
      <View style={styles.nameCol}>
        <View style={styles.change}>
          <Text style={[styles.symbol, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
            {quote.symbol.replace(/^\^/, '')}
          </Text>
          <MarketIcon quote={quote} now={now} />
        </View>
        <Text style={[styles.name, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
          {quote.name}
        </Text>
      </View>
      <Sparkline points={quote.points} base={quote.previousClose} color={tone} width={big ? 110 : 72} />
      <View style={styles.priceCol}>
        <Text style={[styles.price, { color: colors.text, fontFamily: fonts.semibold }]}>{formatPrice(quote.price, quote.currency)}</Text>
        <View style={styles.change}>
          {up ? <ArrowUp size={12} color={tone} strokeWidth={3} /> : <ArrowDown size={12} color={tone} strokeWidth={3} />}
          <Text style={[styles.changeText, { color: tone, fontFamily: fonts.semibold }]}>
            {formatPrice(Math.abs(value), quote.currency)} · {Math.abs(percent).toFixed(2)}%
          </Text>
        </View>
        <Text style={[styles.frame, { color: selected ? colors.accentText : colors.textFaint, fontFamily: fonts.medium }]}>today</Text>
      </View>
    </Pressable>
  );
}

/** Sun: market open. Sunset: pre-market or after hours. Moon: closed. */
function MarketIcon({ quote, now }: { quote: Quote; now: number }) {
  const colors = useColors();
  const phase = marketPhase(quote, now);
  if (phase === 'open') return <Sun size={13} color={colors.accent} />;
  if (phase === 'extended') return <Sunset size={13} color={colors.textMuted} />;
  return <Moon size={13} color={colors.textFaint} />;
}

/** Value and profit or loss across your holdings (in the first one's currency), or null with none. */
function portfolioLine(data: StocksData): string | null {
  const held = Object.entries(data.holdings ?? {}).flatMap(([symbol, h]) => {
    const q = data.quotes?.[symbol];
    return q ? [{ h, q }] : [];
  });
  const currency = held[0]?.q.currency ?? null;
  const rows = held.filter((r) => r.q.currency === currency);
  if (!rows.length) return null;
  const value = rows.reduce((sum, r) => sum + r.q.price * r.h.shares, 0);
  const cost = rows.reduce((sum, r) => sum + r.h.price * r.h.shares, 0);
  const { value: gain, percent } = changeFrom(value, cost);
  const sign = gain >= 0 ? '+' : '−';
  return `${formatPrice(value, currency)} ${sign}${formatPrice(Math.abs(gain), currency)} (${sign}${Math.abs(percent).toFixed(1)}%)`;
}

/** Series fetched this session, so flipping between time frames (or reopening a stock) is instant for a few minutes. */
const seriesCache = new Map<string, { at: number; series: Series }>();
const SERIES_TTL_MS = 5 * 60_000;

/** One stock opened: pick the time frame, see the chart, the change over it, and the day's and year's figures. */
function QuoteDetail({ quote, narrow, holding }: { quote: Quote; narrow: boolean; holding?: Holding }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [range, setRange] = useState<RangeKey>('1d');
  const [loaded, setLoaded] = useState<{ key: string; series: Series } | null>(null);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0);
  const key = `${quote.symbol}|${range}`;

  useEffect(() => {
    if (range === '1d') return;
    const cached = seriesCache.get(key);
    if (cached && Date.now() - cached.at < SERIES_TTL_MS) {
      setLoaded({ key, series: cached.series });
      return;
    }
    let cancelled = false;
    setFailed(false);
    fetchSeries(quote.symbol, range)
      .then((series) => {
        seriesCache.set(key, { at: Date.now(), series });
        if (!cancelled) setLoaded({ key, series });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [key, range, quote.symbol]);

  const frame = RANGES.find((r) => r.key === range) ?? RANGES[0];
  const series: Series | null = range === '1d' ? { points: quote.points, base: quote.previousClose } : loaded?.key === key ? loaded.series : null;
  const { value, percent } = series ? changeFrom(quote.price, series.base) : { value: 0, percent: 0 };
  const tone = value >= 0 ? colors.accent : colors.danger;
  const money = (v: number | undefined) => (typeof v === 'number' ? formatPrice(v, quote.currency) : '–');
  const stats: [string, string][] = [
    ['OPEN', money(quote.open)],
    ['PREVIOUS CLOSE', money(quote.previousClose)],
    ['DAY RANGE', typeof quote.dayLow === 'number' && typeof quote.dayHigh === 'number' ? `${money(quote.dayLow)} – ${money(quote.dayHigh)}` : '–'],
    ['52-WEEK RANGE', typeof quote.yearLow === 'number' && typeof quote.yearHigh === 'number' ? `${money(quote.yearLow)} – ${money(quote.yearHigh)}` : '–'],
    ['VOLUME', typeof quote.volume === 'number' && quote.volume > 0 ? formatVolume(quote.volume) : '–'],
    ['EXCHANGE', quote.exchange ?? '–'],
  ];

  const mine = holding ? changeFrom(quote.price * holding.shares, holding.price * holding.shares) : null;
  return (
    <View style={styles.detail}>
      {holding && mine ? (
        <View>
          <Text style={[styles.statLabel, { color: colors.textFaint, fontFamily: fonts.bold }]}>
            YOU BOUGHT {holding.shares} AT {money(holding.price)} · {formatWhen(holding.at)}
          </Text>
          <Text style={[styles.rangeChange, { color: mine.value >= 0 ? colors.accent : colors.danger, fontFamily: fonts.semibold }]}>
            {money(quote.price * holding.shares)} ({mine.value >= 0 ? '+' : '−'}
            {money(Math.abs(mine.value))}, {mine.value >= 0 ? '+' : '−'}
            {Math.abs(mine.percent).toFixed(2)}%)
          </Text>
        </View>
      ) : null}
      <View style={styles.ranges}>
        {RANGES.map((r) => (
          <Chip key={r.key} label={r.label} selected={range === r.key} onPress={() => setRange(r.key)} />
        ))}
      </View>

      {series ? (
        <>
          <Text style={[styles.rangeChange, { color: tone, fontFamily: fonts.semibold }]}>
            {value >= 0 ? '+' : '−'}
            {formatPrice(Math.abs(value), quote.currency)} ({value >= 0 ? '+' : '−'}
            {Math.abs(percent).toFixed(2)}%) <Text style={{ color: colors.textFaint, fontFamily: fonts.medium }}>{frame.phrase}</Text>
          </Text>
          <View onLayout={(e: LayoutChangeEvent) => setWidth(Math.floor(e.nativeEvent.layout.width))}>
            {width > 0 ? <Sparkline points={series.points} base={series.base} color={tone} width={width} height={96} /> : <View style={{ height: 96 }} />}
          </View>
        </>
      ) : failed ? (
        <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>Couldn’t load that time frame</Text>
      ) : (
        <ActivityIndicator color={colors.textFaint} style={styles.loading} />
      )}

      <View style={styles.stats}>
        {stats.map(([label, text]) => (
          <View key={label} style={narrow ? styles.statNarrow : styles.stat}>
            <Text style={[styles.statLabel, { color: colors.textFaint, fontFamily: fonts.bold }]}>{label}</Text>
            <Text style={[styles.statValue, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
              {text}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A price line, with where it started (yesterday's close for today) as a faint dashed baseline. */
function Sparkline({ points, base, color, width, height = 30 }: { points: number[]; base: number; color: string; width: number; height?: number }) {
  const colors = useColors();
  const line = useMemo(() => {
    if (points.length < 2) return null;
    const min = Math.min(base, ...points);
    const max = Math.max(base, ...points);
    const span = max - min || 1;
    const y = (v: number) => height - 2 - ((v - min) / span) * (height - 4);
    const coords = points.map((v, i) => `${((i / (points.length - 1)) * width).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    return { coords, baseY: y(base) };
  }, [points, base, width, height]);
  if (!line) return <View style={{ width, height }} />;
  return (
    <Svg width={width} height={height}>
      <Polyline points={`0,${line.baseY} ${width},${line.baseY}`} stroke={colors.borderStrong} strokeWidth={1} strokeDasharray="3 3" fill="none" />
      <Polyline points={line.coords} stroke={color} strokeWidth={1.8} fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

/** What you paid: shares, price per share, and when. Saves when all three are valid; clearing the shares removes it. */
function HoldingEditor({ holding, onSave, onSold }: { holding?: Holding; onSave: (h: Holding | null) => void; onSold: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [shares, setShares] = useState(holding ? String(holding.shares) : '');
  const [price, setPrice] = useState(holding ? String(holding.price) : '');
  const [when, setWhen] = useState(holding ? formatWhen(holding.at) : '');
  const save = () => {
    const s = parseFloat(shares);
    const p = parseFloat(price);
    const at = when.trim() ? parseWhen(when) : holding?.at ?? 0;
    if (!shares.trim()) return onSave(null);
    if (s > 0 && p >= 0 && at !== null) onSave({ shares: s, price: p, at });
  };
  const field = (value: string, set: (t: string) => void, placeholder: string, numeric: boolean) => (
    <TextInput
      value={value}
      onChangeText={set}
      onEndEditing={save}
      placeholder={placeholder}
      placeholderTextColor={colors.textFaint}
      keyboardType={numeric ? 'decimal-pad' : 'numbers-and-punctuation'}
      autoCorrect={false}
      style={[styles.searchInput, { color: colors.text, fontFamily: fonts.regular }]}
    />
  );
  return (
    <Surface material="inset" radius={22} style={styles.holding}>
      {field(shares, setShares, 'How many bought', true)}
      {field(price, setPrice, 'Price paid per share', true)}
      {field(when, setWhen, 'Date and time: 2026-03-14 09:30', false)}
      {holding ? (
        <Pressable hitSlop={8} onPress={onSold}>
          <Text style={[styles.matchText, { color: colors.danger, fontFamily: fonts.semibold }]}>Sold: stop tracking my value</Text>
        </Pressable>
      ) : null}
    </Surface>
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
  const [editing, setEditing] = useState<string | null>(null);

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
        <View key={symbol}>
        <SettingRow label={symbol.replace(/^\^/, '')}>
          <SmallButton onPress={() => setEditing(editing === symbol ? null : symbol)}>
            <ShoppingBag size={16} color={data.holdings?.[symbol] ? colors.accent : colors.text} />
          </SmallButton>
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
        {editing === symbol ? (
          <HoldingEditor
            holding={data.holdings?.[symbol]}
            onSave={(h) => {
              const holdings = { ...(data.holdings ?? {}) };
              if (h) holdings[symbol] = h;
              else delete holdings[symbol];
              update({ holdings });
            }}
            onSold={() => {
              const holdings = { ...(data.holdings ?? {}) };
              delete holdings[symbol];
              update({ holdings });
              setEditing(null);
            }}
          />
        ) : null}
        </View>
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
              haptics.step();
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
  half: true,
  polls: true,
  type: 'stocks',
  name: 'Stocks',
  Icon: TrendingUp,
  title: () => 'Stocks',
  Body: StocksBody,
  Settings: StocksSettings,
  summaryBold: (card: RootCard) => portfolioLine(card.data as StocksData),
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
  blockNarrow: {
    gap: 2,
  },
  blockTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  symbolNarrow: {
    flexShrink: 1,
    fontSize: 15,
  },
  priceNarrow: {
    fontSize: 24,
    lineHeight: 30,
  },
  statNarrow: {
    width: '100%',
    gap: 1,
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
  frame: {
    fontSize: 10,
    letterSpacing: 0.4,
  },
  ranges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  detail: {
    gap: 10,
    paddingBottom: 6,
  },
  rangeChange: {
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  loading: {
    marginVertical: 24,
  },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 10,
  },
  stat: {
    width: '50%',
    gap: 1,
  },
  statLabel: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
  statValue: {
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  holding: {
    gap: 4,
    paddingHorizontal: 16,
    paddingVertical: 8,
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
