import { useRootStore, type RootCard } from '@/data/rootStore';
import { cardTitle, isWidgetEnabled, WIDGETS } from '@/root/registry';

/**
 * Searching the cards: "search my cards for milk", "find passport in my notes", "do I have a dentist on my lists".
 * Everything it reads is already on the phone - the text inside each card (notes pages, to-do items, names, places,
 * stops...) - and nothing is sent anywhere.
 */

const CARD_SEARCH_PATTERNS = [
  // "search my cards for milk", "find in cards milk", "search through all cards: milk"
  /^(?:search|find|look)\s+(?:through\s+|in\s+|across\s+)?(?:all\s+)?(?:of\s+)?(?:my\s+|the\s+)?(?:cards?|leaf|notes?|lists?|to ?dos?)\b\s*(?:for\s+|:\s*)?(.+)$/i,
  // "find milk in my cards", "where is my passport number in my notes"
  /^(?:find|search(?:\s+for)?|where(?:'s|\s+is|\s+did\s+i\s+(?:put|write|save|add)))\s+(.+?)\s+(?:in|on|across|through)\s+(?:all\s+)?(?:of\s+)?(?:my\s+|the\s+)?(?:cards?|notes?|lists?|to ?dos?|leaf)$/i,
  // "do I have a dentist on my lists", "did I write down milk in my notes"
  /^(?:do\s+i\s+have|is\s+there|did\s+i\s+(?:write(?:\s+down)?|save|add))\s+(?:a\s+|an\s+|any\s+|the\s+)?(.+?)\s+(?:in|on)\s+(?:my\s+|the\s+)?(?:cards?|notes?|lists?|to ?dos?)$/i,
  // the command line's short form: "cards milk"
  /^cards?\s+(.+)$/i,
];

/** The words searched for, when the text asks to search the cards; null for anything else. */
export function cardSearchQuery(text: string): string | null {
  const t = text.trim().replace(/[?.!]+$/, '');
  for (const pattern of CARD_SEARCH_PATTERNS) {
    const m = pattern.exec(t);
    const q = m?.[1]?.trim().replace(/^["“']|["”']$/g, '').trim();
    if (q && q.length >= 2) return q;
  }
  return null;
}

/** Keys whose values are bookkeeping, not words a person wrote. */
const SKIP_KEY = /^(?:id|.*Id|.*Ids|.*At|.*Key|url|uri|href|link|icon.*|color|colour|theme|forecast|games|cache.*|checkedAt|alarmId|zoom|layout|lat|lon|timezone|tz)$/;

/** Every piece of text a card holds, with where in it (a to-do list's name, a note page, a field). */
function textsOf(value: unknown, where: string, out: { where: string; text: string }[], depth = 0) {
  if (depth > 6 || out.length > 400) return;
  if (typeof value === 'string') {
    const text = value.trim();
    if (text.length >= 2 && text.length <= 2000 && !/^(?:https?:|data:|content:|file:)/i.test(text)) out.push({ where, text });
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) textsOf(item, where, out, depth + 1);
    return;
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    // A to-do list or a notes page names where its items are.
    const label = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : where;
    for (const [key, inner] of Object.entries(obj)) {
      if (SKIP_KEY.test(key)) continue;
      textsOf(inner, Array.isArray(obj.items) && key === 'items' ? label : where, out, depth + 1);
    }
  }
}

interface CardHit {
  card: RootCard;
  /** The words that matched, trimmed to a line. */
  snippet: string;
  /** Where inside the card ("Shopping" list), if known. */
  where: string | null;
}

const tokensOf = (q: string) => q.toLowerCase().split(/\s+/).filter((w) => w.length > 0);

/** A short stretch of `text` around the first matched word. */
function around(text: string, q: string): string {
  const flat = text.replace(/\s+/g, ' ');
  const at = Math.max(0, flat.toLowerCase().indexOf(tokensOf(q)[0] ?? ''));
  const start = Math.max(0, at - 24);
  const piece = flat.slice(start, start + 90).trim();
  return `${start > 0 ? '…' : ''}${piece}${start + 90 < flat.length ? '…' : ''}`;
}

/** The cards on Root that hold every word of `q`: their name, or something written inside them. Best matches first, at most `limit`. */
export function searchCards(q: string, limit = 8): CardHit[] {
  const words = tokensOf(q);
  if (words.length === 0) return [];
  const hits: { hit: CardHit; score: number }[] = [];
  for (const card of useRootStore.getState().cards) {
    if (!isWidgetEnabled(card.type)) continue;
    const title = cardTitle(card);
    const titleLower = `${title} ${WIDGETS[card.type].name}`.toLowerCase();
    const texts: { where: string; text: string }[] = [];
    textsOf(card.data, '', texts);
    let best: { where: string; text: string } | null = null;
    for (const entry of texts) {
      const lower = entry.text.toLowerCase();
      if (words.every((w) => lower.includes(w))) {
        // Shorter text is a closer match (a task, not a whole note).
        if (!best || entry.text.length < best.text.length) best = entry;
      }
    }
    const inTitle = words.every((w) => titleLower.includes(w));
    if (!best && !inTitle) continue;
    hits.push({
      hit: { card, snippet: best ? around(best.text, q) : WIDGETS[card.type].summary(card), where: best?.where || null },
      score: (inTitle ? 100 : 0) + (best ? 50 - Math.min(40, best.text.length / 10) : 0),
    });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit).map((h) => h.hit);
}
