/**
 * Currency rates from Frankfurter — free, keyless, and based on the European
 * Central Bank's daily reference rates (updated each working day).
 */

const API = 'https://api.frankfurter.dev/v1';

export interface RateTable {
  base: string;
  /** Date the ECB published these rates. */
  date: string;
  rates: Record<string, number>;
  fetchedAt: number;
}

export async function fetchRates(base: string): Promise<RateTable> {
  const res = await fetch(`${API}/latest?base=${encodeURIComponent(base)}`);
  if (!res.ok) throw new Error(`Rates failed (${res.status})`);
  const json = (await res.json()) as { base: string; date: string; rates: Record<string, number> };
  return { base: json.base, date: json.date, rates: { ...json.rates, [json.base]: 1 }, fetchedAt: Date.now() };
}

export async function fetchCurrencies(): Promise<Record<string, string>> {
  const res = await fetch(`${API}/currencies`);
  if (!res.ok) throw new Error(`Currencies failed (${res.status})`);
  return (await res.json()) as Record<string, string>;
}

/** Rates older than this are refreshed (they only change once a working day). */
export const RATES_STALE_MS = 6 * 60 * 60 * 1000;
