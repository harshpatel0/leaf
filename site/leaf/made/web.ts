/**
 * The internet, as far as the website's phone is concerned. Nothing here asks anybody anything: a card gets something made up,
 * or hears that it's offline.
 */
const NOS = [
  'I’d love to, but my calendar has a flat tyre.', 'I’ve checked with my future self and we’re both busy.', 'My plants have asked me to stay in.',
  'I’m allergic to that day of the week.', 'I would, but then I’d have done it.', 'I’ve reached my yes limit for the month.',
];
/** To one Australian dollar. */
const RATES: Record<string, number> = { AUD: 1, USD: 0.66, EUR: 0.57, GBP: 0.49, NZD: 1.12, JPY: 101, CNY: 4.7, INR: 58, SGD: 0.86, CAD: 0.91, CHF: 0.53, HKD: 5.1, IDR: 10_900, THB: 21.4, MYR: 2.75, PHP: 38.6, KRW: 930, ZAR: 11.6 };
let no = 0;

/** Coconuts, by nobody. A line every four seconds, over and over. */
const COCONUT = [
  'I bought a hat, I bought a boat', 'I bought a goat to wear my coat', 'But nothing ever fills the hut', 'Quite like one more coconut',
  'One for breakfast, one for tea', 'One for you and nine for me', 'My doctor said to knock it off', 'I knocked one off. It hit the doc',
  'Oh, roll it down the hill to town', 'It’s hairy and it’s round and brown', 'The door is stuck, it won’t go shut', 'There’s always one more coconut',
];
const sung = Array.from({ length: 38 }, (_, i) => `[${Math.floor((i * 4) / 60)}:${String((i * 4) % 60).padStart(2, '0')}.00] ${COCONUT[i % COCONUT.length]}`).join('\n');

/** A day's prices that end where they should. */
export function wiggle(from: number, to: number, points: number, seed: number): number[] {
  return Array.from({ length: points }, (_, i) => {
    const t = i / (points - 1);
    return from + (to - from) * t + Math.abs(from) * 0.004 * Math.sin(t * Math.PI) * (Math.sin(i * 0.55 + seed) + 0.6 * Math.sin(i * 1.3 + seed * 2));
  });
}

function answer(url: URL): unknown {
  if (url.host === 'lrclib.net') return url.pathname.endsWith('/get') && url.searchParams.get('artist_name') === 'The Husks' ? { syncedLyrics: sung } : [];
  if (url.host === 'naas.isalman.dev') return { reason: NOS[(no += 1) % NOS.length] };
  if (/adsb\.(lol|fi)$/.test(url.host) && url.pathname.includes('/callsign/')) return { ac: [{ flight: 'LEAF1', r: 'VH-LEF', t: 'A21N', lat: -33.9, lon: 129.6, alt_baro: 35_000, gs: 468, track: 98, seen_pos: 1 }] };
  if (url.host === 'vrs-standing-data.adsb.lol') return { _airports: [{ name: 'Perth', icao: 'YPPH', iata: 'PER', location: 'Perth', lat: -31.94, lon: 115.97 }, { name: 'Melbourne', icao: 'YMML', iata: 'MEL', location: 'Melbourne', lat: -37.67, lon: 144.84 }] };
  if (url.host === 'api.frankfurter.dev') {
    const base = RATES[url.searchParams.get('base') ?? 'AUD'];
    const date = new Date().toISOString().slice(0, 10);
    return base && Object.entries(RATES).map(([quote, rate]) => ({ date, quote, rate: rate / base }));
  }
  return undefined;
}

const real = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href);
  // Its own files.
  if (url.origin === location.origin || url.protocol === 'data:' || url.protocol === 'blob:') return real(input, init);
  const said = answer(url);
  await new Promise((done) => setTimeout(done, 350));
  if (said === undefined) throw new TypeError('This phone is made up, and so is its internet');
  return Response.json(said);
};
