/**
 * Matching what's said to Leaf Assistant against the phrases a server listed ("turn on the {room} lights"), on the phone. A phrase
 * can be said `exact`ly, as a `variation` that means the same ("could you switch my kitchen light on"), or only `close` to it (a typo,
 * a word missing or extra, another order), which is never enough to run anything without a tap. No imports.
 */
export type Likeness = 'exact' | 'variation' | 'close';

export interface PhraseMatch {
  /** What fills the blanks, as it was said. */
  inputs: Record<string, string>;
  /** The phrase with its blanks filled in. */
  said: string;
}

const MAX_QUESTION = 200;
/** The most words a blank takes. */
const MAX_BLANK = 8;

const BLANK = /^\{([a-z][a-z0-9_]{0,30})\}$/i;

const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N}\s'{}_%.-]/gu, ' ')
    .split(/\s+/)
    .map((word) => word.replace(/^[.-]+|[.]+$/g, ''))
    .filter(Boolean);

/** Whether a phrase can be used: at least two words of its own (a single one would catch too much), at most two blanks, never side by side. */
export function usablePhrase(phrase: string): boolean {
  const words = wordsOf(phrase);
  const blanks = words.map((word) => BLANK.test(word));
  const names = words.filter((_, i) => blanks[i]);
  if (words.some((word, i) => !blanks[i] && /[{}]/.test(word))) return false;
  return words.length - names.length >= 2 && names.length <= 2 && new Set(names).size === names.length && !blanks.some((blank, i) => blank && blanks[i + 1]);
}

// ------------------------------------------------------------------ words that come to the same thing

interface Token {
  /** As it was said (empty for a word that was only implied). */
  raw: string;
  /** What it's compared by. */
  norm: string;
  blank: string | null;
  /** Can come and go without changing the meaning. */
  small: boolean;
}

const SMALL = new Set(['the', 'a', 'an', 'my', 'our', 'is', 'are', 'please', 'just']);
/** Manners around a request, longest first. */
const OPENERS = ['i would like you to', "i'd like you to", 'i want you to', 'go ahead and', 'can you', 'could you', 'would you', 'will you', 'please', 'hey', 'ok', 'okay', 'leaf', 'just'].map((s) => s.split(' '));
const CLOSERS = ['thank you', 'right now', 'for me', 'please', 'thanks', 'now'].map((s) => s.split(' '));

const SAME: Record<string, string> = { display: 'show', shut: 'close', begin: 'start', increase: 'raise', decrease: 'lower' };
/** One word that says two. */
const SPLIT: Record<string, [string, string]> = { "what's": ['what', 'is'], whats: ['what', 'is'], "how's": ['how', 'is'], hows: ['how', 'is'], "where's": ['where', 'is'] };
const TURN = new Set(['turn', 'switch', 'put', 'flip']);
const TURN_ON = new Set(['enable', 'activate']);
const TURN_OFF = new Set(['disable', 'deactivate']);

/** Words that change what's meant: never skipped or taken for a typo, however close the rest is. */
const FIRM = new Set(["don't", 'dont', 'not', 'never', 'no', 'without', 'except', 'stop', 'cancel', 'undo', 'on', 'off', 'up', 'down', 'in', 'out', 'all', 'every']);

const singular = (word: string) => (word.length > 3 && /[^siu]s$/.test(word) ? word.slice(0, -1) : word);
const token = (raw: string, norm = SAME[raw] ?? singular(raw)): Token => ({ raw, norm, blank: BLANK.exec(raw)?.[1] ?? null, small: SMALL.has(raw) });

function trim(words: string[]): string[] {
  let out = words;
  for (let again = true; again; ) {
    const from = OPENERS.find((o) => o.length < out.length && o.every((w, i) => out[i] === w));
    if (from) out = out.slice(from.length);
    const to = CLOSERS.find((c) => c.length < out.length && c.every((w, i) => out[out.length - c.length + i] === w));
    if (to) out = out.slice(0, -to.length);
    again = !!from || !!to;
  }
  return out;
}

/** Words ready to compare: manners off, "switch the lights on" and "enable the lights" both as "turn on the lights". */
function tokensOf(words: string[]): Token[] {
  const out = trim(words).flatMap((word) => (Object.hasOwn(SPLIT, word) ? [token(word, SPLIT[word][0]), { ...token(''), norm: SPLIT[word][1], small: true }] : [token(word)]));
  const first = out[0];
  if (!first || out.length < 2) return out;
  if (TURN_ON.has(first.raw) || TURN_OFF.has(first.raw)) return [token(first.raw, 'turn'), token('', TURN_ON.has(first.raw) ? 'on' : 'off'), ...out.slice(1)];
  if (!TURN.has(first.raw)) return out;
  const verb = { ...first, norm: 'turn' };
  const way = (t: Token) => t.raw === 'on' || t.raw === 'off';
  if (way(out[1])) return [verb, ...out.slice(1)];
  const last = out[out.length - 1];
  return way(last) ? [verb, last, ...out.slice(1, -1)] : out;
}

/** One slip of the finger: a letter wrong, missing, extra or swapped with the next. Only in words long enough for it to be plain. */
function isTypo(a: string, b: string): boolean {
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1 || /\d/.test(a + b)) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (s: string, n: number) => s.slice(i + n);
  return rest(a, 1) === rest(b, 1) || rest(a, 1) === rest(b, 0) || rest(a, 0) === rest(b, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, 2) === rest(b, 2));
}

// ------------------------------------------------------------------ matching

/** `slips`: how many words may be wrong, missing or extra. `loose`: small words may come and go. */
function align(phrase: Token[], said: Token[], loose: boolean, slips: number): Record<string, string> | null {
  // Where it has already failed from, so a long sentence can't take long.
  const dead = new Set<string>();
  // With a blank, a missing word could end up as what fills it ("turn on the lights", in no room).
  const canMiss = phrase.every((t) => !t.blank);
  const go = (p: number, s: number, left: number): Record<string, string> | null => {
    if (p === phrase.length && s === said.length) return {};
    const key = `${p},${s},${left}`;
    if (dead.has(key)) return null;
    const want = phrase[p] as Token | undefined;
    const have = said[s] as Token | undefined;
    let found: Record<string, string> | null = null;
    if (want?.blank) {
      for (let n = 1; !found && n <= MAX_BLANK && s + n <= said.length; n++) {
        const text = said.slice(s, s + n).map((t) => t.raw).filter(Boolean).join(' ');
        const rest = text && !(loose && said.slice(s, s + n).every((t) => t.small)) ? go(p + 1, s + n, left) : null;
        if (rest) found = { [want.blank]: text, ...rest };
      }
    } else if (want && have && (loose ? want.norm === have.norm || (want.small && have.small) : want.raw === have.raw)) found = go(p + 1, s + 1, left);
    if (!found && loose && want?.small) found = go(p + 1, s, left);
    if (!found && loose && have?.small) found = go(p, s + 1, left);
    if (!found && left > 0) {
      const canSlip = (t?: Token) => !!t && !t.blank && !FIRM.has(t.norm);
      if (canSlip(want) && canSlip(have) && isTypo(want!.norm, have!.norm)) found = go(p + 1, s + 1, left - 1);
      // Something said that's left out here must not be a number either: "in 10" matters.
      if (!found && canSlip(have) && !/\d/.test(have!.raw)) found = go(p, s + 1, left - 1);
      if (!found && canMiss && canSlip(want)) found = go(p + 1, s, left - 1);
    }
    if (!found) dead.add(key);
    return found;
  };
  return go(0, 0, slips);
}

const plain = (words: string[]): Token[] => words.map((word) => token(word));

/** Whether `question` is that phrase, as nearly as `likeness` asks for, and what fills its blanks. */
export function matchPhrase(phrase: string, question: string, likeness: Likeness): PhraseMatch | null {
  if (question.length > MAX_QUESTION) return null;
  const want = wordsOf(phrase);
  const have = wordsOf(question.replace(/[{}]/g, ' '));
  const done = (inputs: Record<string, string> | null): PhraseMatch | null =>
    inputs && { inputs, said: phrase.replace(/\{(\w+)\}/g, (all, name: string) => inputs[name.toLowerCase()] ?? all) };
  if (likeness === 'exact') return done(align(plain(want), plain(have), false, 0));

  const a = tokensOf(want);
  const b = tokensOf(have);
  // With fewer words that carry its meaning, a phrase has to be said as it is.
  const telling = (tokens: Token[]) => tokens.filter((t) => !t.small && !t.blank).map((t) => t.norm);
  const own = telling(a);
  if (own.length < 2) return null;
  if (likeness === 'variation') return done(align(a, b, true, 0));
  if (own.length >= 3) {
    const slipped = align(a, b, true, 1);
    if (slipped) return done(slipped);
  }
  return a.every((t) => !t.blank) && own.sort().join(' ') === telling(b).sort().join(' ') ? done({}) : null;
}
