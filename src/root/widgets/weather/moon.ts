/** The moon's phase, worked out on the phone - no service needed. */

/** A new moon (6 Jan 2000, 18:14 UTC) and the average time from one new moon to the next. */
const NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14);
const SYNODIC_DAYS = 29.530588853;
const DAY_MS = 86_400_000;

export interface MoonPhase {
  /** 0 = new, 0.25 = first quarter, 0.5 = full, 0.75 = last quarter; then round to new again. */
  phase: number;
  /** How much of the disc is lit, 0-1. */
  illumination: number;
  name: string;
}

const NAMES = [
  'New moon',
  'Waxing crescent',
  'First quarter',
  'Waxing gibbous',
  'Full moon',
  'Waning gibbous',
  'Last quarter',
  'Waning crescent',
];

export function moonPhase(at: number): MoonPhase {
  const cycles = (at - NEW_MOON_MS) / DAY_MS / SYNODIC_DAYS;
  const phase = cycles - Math.floor(cycles);
  const illumination = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  // Eight named stages, each centred on its moment (new at 0, full at 0.5) so "Full moon" lasts a day or two.
  const name = NAMES[Math.floor(phase * 8 + 0.5) % 8];
  return { phase, illumination, name };
}
