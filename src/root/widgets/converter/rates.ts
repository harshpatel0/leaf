/**
 * Exchange rates from Frankfurter: free, keyless, and gathered each day from the world's central banks (and
 * exchanges, for cryptocurrencies).
 */

const API = 'https://api.frankfurter.dev/v2';

export interface RateTable {
  base: string;
  /** Day of the newest rates here. */
  date: string;
  rates: Record<string, number>;
  /** The day of each that's older than that. A table without this is from before Leaf had every currency. */
  older?: Record<string, string>;
  fetchedAt: number;
}

export async function fetchRates(base: string): Promise<RateTable> {
  const res = await fetch(`${API}/rates?base=${encodeURIComponent(base)}`);
  if (!res.ok) throw new Error(`Rates failed (${res.status})`);
  const list = (await res.json()) as { date: string; quote: string; rate: number }[];
  const date = list.reduce((newest, one) => (one.date > newest ? one.date : newest), '');
  const older = Object.fromEntries(list.filter((one) => one.date < date).map((one) => [one.quote, one.date]));
  return { base, date, rates: { ...Object.fromEntries(list.map((one) => [one.quote, one.rate])), [base]: 1 }, older, fetchedAt: Date.now() };
}

/** Rates older than this are refreshed (they change about once a day). */
export const RATES_STALE_MS = 6 * 60 * 60 * 1000;
