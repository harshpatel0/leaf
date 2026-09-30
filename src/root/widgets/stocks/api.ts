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
}

export interface SymbolMatch {
  symbol: string;
  name: string;
  kind: string;
  exchange: string;
}

export async function fetchQuote(symbol: string): Promise<Quote> {
  const res = await fetch(`${CHART}/${encodeURIComponent(symbol)}?range=1d&interval=5m`);
  if (!res.ok) throw new Error(`Quote failed (${res.status})`);
  const json = (await res.json()) as {
    chart?: {
      result?: {
        meta: {
          symbol: string;
          shortName?: string;
          longName?: string;
          currency?: string;
          regularMarketPrice: number;
          chartPreviousClose?: number;
          previousClose?: number;
          regularMarketTime?: number;
        };
        indicators?: { quote?: { close?: (number | null)[] }[] };
      }[];
    };
  };
  const result = json.chart?.result?.[0];
  if (!result) throw new Error('No such symbol');
  const meta = result.meta;
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  return {
    symbol: meta.symbol,
    name: meta.shortName ?? meta.longName ?? meta.symbol,
    currency: meta.currency ?? null,
    price: meta.regularMarketPrice,
    previousClose: meta.chartPreviousClose ?? meta.previousClose ?? meta.regularMarketPrice,
    points: closes.filter((v): v is number => typeof v === 'number'),
    time: meta.regularMarketTime ?? Math.floor(Date.now() / 1000),
  };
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

export function formatPrice(value: number, currency: string | null): string {
  const digits = Math.abs(value) >= 1000 ? 0 : Math.abs(value) >= 1 ? 2 : 4;
  const text = value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const symbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'JPY' ? '¥' : '';
  return symbol ? `${symbol}${text}` : `${text}${currency ? ` ${currency}` : ''}`;
}
