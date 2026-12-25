/**
 * Matching what's said to Leaf Assistant against the phrases a server listed ("turn on the {room} lights"). Done on the phone, word
 * for word and never by likeness, so a server hears only what was plainly meant for it. No imports.
 */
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

function match(phrase: string[], said: string[], p: number, s: number, found: Record<string, string>): Record<string, string> | null {
  if (p === phrase.length) return s === said.length ? found : null;
  const blank = BLANK.exec(phrase[p])?.[1];
  if (!blank) return phrase[p] === said[s] ? match(phrase, said, p + 1, s + 1, found) : null;
  for (let n = 1; n <= MAX_BLANK && s + n <= said.length; n++) {
    const rest = match(phrase, said, p + 1, s + n, { ...found, [blank]: said.slice(s, s + n).join(' ') });
    if (rest) return rest;
  }
  return null;
}

/** What fills the blanks when `question` is that phrase, else null. "Please" at either end is only manners. */
export function matchPhrase(phrase: string, question: string): Record<string, string> | null {
  if (question.length > MAX_QUESTION) return null;
  const said = wordsOf(question.replace(/[{}]/g, ' '));
  if (said[0] === 'please') said.shift();
  if (said.at(-1) === 'please') said.pop();
  return match(wordsOf(phrase), said, 0, 0, {});
}
