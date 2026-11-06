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
import { lotsOf, positionOf, formatWhen, PurchaseSheet, type Lot } from '@/root/widgets/stocks/purchases';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

interface StocksData {
  /** Yahoo symbols, in order: AAPL, ^GSPC, BTC-USD, VOD.L… */
  symbols?: string[];
  quotes?: Record<string, Quote>;
  checkedAt?: number;
  /** What you bought, by symbol: shares, price paid per share, and when. */
  holdings?: Record<string, Lot[] | Lot>;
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
  const [buying, setBuying] = useState<{ symbol: string; n: number } | null>(null);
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

  const sell = (symbol: string) => {
    const holdings = { ...(data.holdings ?? {}) };
    delete holdings[symbol];
    update({ holdings });
  };
  const total = portfolio(data);
  const shown = expanded || fullscreen ? symbols : symbols.slice(0, COLLAPSED_ROWS);

  return (
    <View style={styles.gap}>
      {header}
      {total ? (
        <Text style={[styles.total, { color: total.up ? colors.accent : colors.danger, fontFamily: fonts.bold }]} numberOfLines={1} adjustsFontSizeToFit>
          {total.text}
        </Text>
      ) : null}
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
              {(expanded || fullscreen) && !showing && quote ? <HoldingLine quote={quote} lots={lotsOf(data.holdings?.[symbol])} /> : null}
              {showing && quote ? <QuoteDetail quote={quote} narrow={narrow} lots={lotsOf(data.holdings?.[symbol])} onBuy={() => setBuying({ symbol, n: (buying?.n ?? 0) + 1 })} onSold={() => sell(symbol)} /> : null}
            </View>
          );
        })
      )}
      {expanded || fullscreen ? (
        <Text style={[styles.note, { color: error ? colors.danger : colors.textFaint, fontFamily: fonts.regular }]}>
          {error ?? 'Tap a stock for its chart and details · Yahoo Finance, may be delayed'}
        </Text>
      ) : null}
      <PurchaseSheet
        key={buying?.n ?? 0}
        visible={!!buying}
        onClose={() => setBuying(null)}
        symbols={symbols}
        symbol={buying?.symbol ?? null}
        quotes={data.quotes}
        onSave={(symbol, lot) => update({ holdings: { ...(data.holdings ?? {}), [symbol]: [...lotsOf(data.holdings?.[symbol]), lot] } })}
      />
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

/** One line under a stock you hold: shares, what they're worth, and the profit or loss. Nothing if you don't hold it. */
function HoldingLine({ quote, lots }: { quote: Quote; lots: Lot[] }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (!lots.length) return null;
  const pos = positionOf(lots);
  const { value, percent } = changeFrom(quote.price * pos.shares, pos.cost);
  const sign = value >= 0 ? '+' : '−';
  return (
    <Text style={[styles.note, { color: value >= 0 ? colors.accent : colors.danger, fontFamily: fonts.semibold }]} numberOfLines={1}>
      {+pos.shares.toFixed(6)} held · {formatPrice(quote.price * pos.shares, quote.currency)} · {sign}
      {formatPrice(Math.abs(value), quote.currency)} ({sign}
      {Math.abs(percent).toFixed(2)}%)
    </Text>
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
function portfolio(data: StocksData): { text: string; up: boolean } | null {
  const held = Object.entries(data.holdings ?? {}).flatMap(([symbol, raw]) => {
    const q = data.quotes?.[symbol];
    const lots = lotsOf(raw);
    return q && lots.length ? [{ pos: positionOf(lots), q }] : [];
  });
  const currency = held[0]?.q.currency ?? null;
  const rows = held.filter((r) => r.q.currency === currency);
  if (!rows.length) return null;
  const value = rows.reduce((sum, r) => sum + r.q.price * r.pos.shares, 0);
  const cost = rows.reduce((sum, r) => sum + r.pos.cost, 0);
  const { value: gain, percent } = changeFrom(value, cost);
  const sign = gain >= 0 ? '+' : '−';
  return { text: `${formatPrice(value, currency)} ${sign}${formatPrice(Math.abs(gain), currency)} (${sign}${Math.abs(percent).toFixed(1)}%)`, up: gain >= 0 };
}

/** Series fetched this session, so flipping between time frames (or reopening a stock) is instant for a few minutes. */
const seriesCache = new Map<string, { at: number; series: Series }>();
const SERIES_TTL_MS = 5 * 60_000;

/** One stock opened: pick the time frame, see the chart, the change over it, and the day's and year's figures. */
function QuoteDetail({ quote, narrow, lots, onBuy, onSold }: { quote: Quote; narrow: boolean; lots: Lot[]; onBuy: () => void; onSold: () => void }) {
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

  const pos = positionOf(lots);
  const mine = lots.length ? changeFrom(quote.price * pos.shares, pos.cost) : null;
  const tint = mine && mine.value >= 0 ? colors.accent : colors.danger;
  return (
    <View style={styles.detail}>
      <View style={styles.mine}>
        {mine ? (
          <>
            <Text style={[styles.statLabel, { color: colors.textFaint, fontFamily: fonts.bold }]}>
              YOU HOLD {+pos.shares.toFixed(6)} · AVERAGE {money(pos.average)}
            </Text>
            <Text style={[styles.rangeChange, { color: tint, fontFamily: fonts.bold }]}>
              {money(quote.price * pos.shares)} ({mine.value >= 0 ? '+' : '−'}
              {money(Math.abs(mine.value))}, {mine.value >= 0 ? '+' : '−'}
              {Math.abs(mine.percent).toFixed(2)}%)
            </Text>
            {lots.map((lot, i) => (
              <Text key={i} style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                {+lot.shares.toFixed(6)} at {money(lot.price)} · {formatWhen(lot.at)}
              </Text>
            ))}
          </>
        ) : null}
        <View style={styles.mineButtons}>
          <PressableSurface material={mine ? 'inset' : 'accent'} radius={18} style={styles.mineButton} onPress={onBuy}>
            <Text style={[styles.mineLabel, { color: mine ? colors.text : colors.accentInk, fontFamily: fonts.semibold }]}>
              {mine ? 'Add another purchase' : 'I own this'}
            </Text>
          </PressableSurface>
          {mine ? (
            <PressableSurface material="inset" radius={18} style={styles.mineButton} onPress={onSold}>
              <Text style={[styles.mineLabel, { color: colors.danger, fontFamily: fonts.semibold }]}>I’ve sold it</Text>
            </PressableSurface>
          ) : null}
        </View>
      </View>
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

/** Your symbols (move / remove) and a search to add more. */
function StocksSettings({ card, update, expanded }: WidgetSettingsProps) {
  const data = card.data as StocksData;
  const symbols = data.symbols ?? DEFAULT_SYMBOLS;
  const colors = useColors();
  const fonts = useFontFamily();
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<SymbolMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [buying, setBuying] = useState<{ symbol: string; n: number } | null>(null);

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
          <SmallButton onPress={() => setBuying({ symbol, n: (buying?.n ?? 0) + 1 })}>
            <ShoppingBag size={16} color={lotsOf(data.holdings?.[symbol]).length ? colors.accent : colors.text} />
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
        </View>
      ))}
      <PurchaseSheet
        key={buying?.n ?? 0}
        visible={!!buying}
        onClose={() => setBuying(null)}
        symbols={symbols}
        symbol={buying?.symbol ?? null}
        quotes={data.quotes}
        onSave={(symbol, lot) => update({ holdings: { ...(data.holdings ?? {}), [symbol]: [...lotsOf(data.holdings?.[symbol]), lot] } })}
      />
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
  summaryBold: (card: RootCard) => portfolio(card.data as StocksData)?.text ?? null,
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
  mine: { gap: 4 },
  total: { fontSize: 15 },
  mineButtons: { flexDirection: 'row', gap: 8, marginTop: 6 },
  mineButton: { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center' },
  mineLabel: { fontSize: 13 },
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
