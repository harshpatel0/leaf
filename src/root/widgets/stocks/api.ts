/**
 * Market data from Yahoo Finance's public chart and search endpoints -
 * keyless. Only the ticker symbols are sent. Prices can be delayed by the
 * exchange (typically up to 15 minutes).
 */

const CHART = 'https://query1.finance.yahoo.com/v8/finance/chart';
const SEARCH = 'https://query1.finance.yahoo.com/v1/finance/search';

export interface Quote {
  symbol: string;
  name: string;
  currency: string | null;
  price: number;
  previousClose: number;
  /** Today's intraday closes, oldest first (nulls dropped) - for the sparkline. */
  points: number[];
  /** Seconds since epoch of the last trade. */
  time: number;
  /** Today's first price, high and low, and shares traded - for the details when the card is opened. */
  open?: number;
  dayHigh?: number;
  dayLow?: number;
  volume?: number;
  /** The last 52 weeks' extremes. */
  yearHigh?: number;
  yearLow?: number;
  /** "NasdaqGS", "ASX"… */
  exchange?: string;
  /** Today's session times (seconds): pre-market start, open, close, after-hours end. */
  session?: { pre: number; open: number; close: number; post: number };
}

/** Open, in the pre-market / after-hours stretch, or closed - from the quote's session times. */
export function marketPhase(quote: Quote, nowMs: number): 'open' | 'extended' | 'closed' {
  const s = quote.session;
  if (!s) return 'closed';
  const t = nowMs / 1000;
  if (t >= s.open && t < s.close) return 'open';
  return t >= s.pre && t < s.post ? 'extended' : 'closed';
}

export interface SymbolMatch {
  symbol: string;
  name: string;
  kind: string;
  exchange: string;
}

/** The time frames the details can show, each with Yahoo's range and the size of one point on its chart. */
export const RANGES = [
  { key: '1d', label: '1D', phrase: 'today', range: '1d', interval: '5m' },
  { key: '5d', label: '5D', phrase: 'past 5 days', range: '5d', interval: '30m' },
  { key: '1mo', label: '1M', phrase: 'past month', range: '1mo', interval: '1d' },
  { key: '6mo', label: '6M', phrase: 'past 6 months', range: '6mo', interval: '1d' },
  { key: '1y', label: '1Y', phrase: 'past year', range: '1y', interval: '1d' },
  { key: '5y', label: '5Y', phrase: 'past 5 years', range: '5y', interval: '1wk' },
] as const;

export type RangeKey = (typeof RANGES)[number]['key'];

interface ChartResponse {
  chart?: {
    result?: {
      meta: {
        symbol: string;
        shortName?: string;
        longName?: string;
        currency?: string;
        exchangeName?: string;
        fullExchangeName?: string;
        regularMarketPrice: number;
        regularMarketDayHigh?: number;
        regularMarketDayLow?: number;
        regularMarketVolume?: number;
        fiftyTwoWeekHigh?: number;
        fiftyTwoWeekLow?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        regularMarketTime?: number;
        currentTradingPeriod?: { pre: { start: number }; regular: { start: number; end: number }; post: { end: number } };
      };
      timestamp?: number[];
      indicators?: { quote?: { close?: (number | null)[]; open?: (number | null)[] }[] };
    }[];
  };
}

const numbers = (values: (number | null)[] | undefined) => (values ?? []).filter((v): v is number => typeof v === 'number');

async function getChart(symbol: string, range: string, interval: string) {
  const res = await fetch(`${CHART}/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`);
  if (!res.ok) throw new Error(`Quote failed (${res.status})`);
  const result = ((await res.json()) as ChartResponse).chart?.result?.[0];
  if (!result) throw new Error('No such symbol');
  return result;
}

export async function fetchQuote(symbol: string): Promise<Quote> {
  const result = await getChart(symbol, '1d', '5m');
  const meta = result.meta;
  if (typeof meta.regularMarketPrice !== 'number') throw new Error('No price');
  const quote = result.indicators?.quote?.[0];
  return {
    symbol: meta.symbol,
    name: meta.shortName ?? meta.longName ?? meta.symbol,
    currency: meta.currency ?? null,
    price: meta.regularMarketPrice,
    previousClose: meta.chartPreviousClose ?? meta.previousClose ?? meta.regularMarketPrice,
    points: numbers(quote?.close),
    time: meta.regularMarketTime ?? Math.floor(Date.now() / 1000),
    open: numbers(quote?.open)[0],
    dayHigh: meta.regularMarketDayHigh,
    dayLow: meta.regularMarketDayLow,
    volume: meta.regularMarketVolume,
    yearHigh: meta.fiftyTwoWeekHigh,
    yearLow: meta.fiftyTwoWeekLow,
    exchange: meta.fullExchangeName ?? meta.exchangeName,
    session: meta.currentTradingPeriod && {
      pre: meta.currentTradingPeriod.pre.start,
      open: meta.currentTradingPeriod.regular.start,
      close: meta.currentTradingPeriod.regular.end,
      post: meta.currentTradingPeriod.post.end,
    },
  };
}

/** A symbol's closes over a time frame, and the price it started from (what the change is measured against). */
export interface Series {
  points: number[];
  /** Where the frame began: yesterday's close for 1D, otherwise its first close. */
  base: number;
}

export async function fetchSeries(symbol: string, key: RangeKey): Promise<Series> {
  const frame = RANGES.find((r) => r.key === key) ?? RANGES[0];
  const result = await getChart(symbol, frame.range, frame.interval);
  const points = numbers(result.indicators?.quote?.[0]?.close);
  const meta = result.meta;
  const base = key === '1d' ? (meta.chartPreviousClose ?? meta.previousClose ?? points[0]) : points[0];
  return { points, base: base ?? meta.regularMarketPrice };
}

export async function searchSymbols(query: string): Promise<SymbolMatch[]> {
  const res = await fetch(`${SEARCH}?q=${encodeURIComponent(query)}&quotesCount=8&newsCount=0`);
  if (!res.ok) return [];
  const json = (await res.json()) as {
    quotes?: { symbol?: string; shortname?: string; longname?: string; quoteType?: string; exchDisp?: string }[];
  };
  return (json.quotes ?? [])
    .filter((q) => q.symbol && q.quoteType !== 'FUTURE' && q.quoteType !== 'OPTION')
    .map((q) => ({
      symbol: q.symbol as string,
      name: q.shortname ?? q.longname ?? (q.symbol as string),
      kind: q.quoteType ?? '',
      exchange: q.exchDisp ?? '',
    }));
}

export function changeOf(quote: Quote): { value: number; percent: number } {
  const value = quote.price - quote.previousClose;
  return { value, percent: quote.previousClose ? (value / quote.previousClose) * 100 : 0 };
}

/** The change from `base` to `price`, in money and per cent. */
export function changeFrom(price: number, base: number): { value: number; percent: number } {
  const value = price - base;
  return { value, percent: base ? (value / base) * 100 : 0 };
}

export function formatPrice(value: number, currency: string | null): string {
  const digits = Math.abs(value) >= 1000 ? 0 : Math.abs(value) >= 1 ? 2 : 4;
  const text = value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const symbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'JPY' ? '¥' : '';
  return symbol ? `${symbol}${text}` : `${text}${currency ? ` ${currency}` : ''}`;
}

/** "1.2M", "48.3K" - a share count, short. */
export function formatVolume(value: number): string {
  if (value >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return String(value);
}

/**
 * The price at a moment in the past: the first trade at or after it (so a buy on a weekend or overnight
 * gets the next open). Minute bars reach back 7 days, 5-minute bars about 60; older than that
 * ponytail: it uses that day's opening price, so it is only approximate. With no trade since then (just now,
 * or the market is shut), it's the latest price.
 */
export async function fetchPriceAt(symbol: string, atMs: number): Promise<number> {
  const at = Math.floor(atMs / 1000);
  const days = (Date.now() - atMs) / 86_400_000;
  const daily = days >= 59;
  const interval = days < 7 ? '1m' : daily ? '1d' : '5m';
  const from = at - (daily ? 2 * 86_400 : 0);
  const res = await fetch(`${CHART}/${encodeURIComponent(symbol)}?period1=${from}&period2=${at + 4 * 86_400}&interval=${interval}`);
  if (!res.ok) throw new Error(`Price lookup failed (${res.status})`);
  const result = ((await res.json()) as ChartResponse).chart?.result?.[0];
  const times = result?.timestamp ?? [];
  const opens = result?.indicators?.quote?.[0]?.open ?? [];
  const bars = times.map((t, i) => ({ t, open: opens[i] })).filter((b): b is { t: number; open: number } => typeof b.open === 'number');
  // A daily bar is stamped at its day's open, so the day containing the moment is the last one at or before it.
  const bar = daily ? ([...bars].reverse().find((b) => b.t <= at) ?? bars[0]) : bars.find((b) => b.t >= at);
  if (bar) return bar.open;
  // Bars are stamped when they start, so a moment just gone has none after it yet.
  const last = result?.meta;
  if (days >= 0 && typeof last?.regularMarketPrice === 'number' && (last.regularMarketTime ?? Infinity) < at + 300) return last.regularMarketPrice;
  throw new Error('No price then');
}
