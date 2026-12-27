/** Leaf Assistant's word-matching, as Understander.kt does it on the phone, with the same phrases. Change one, change the other. */
import type { AssistantEntity, AssistantMatch } from '@/native/assistant';

import { absent, now } from '../../../desktop/shims/none';
import phrases from '../made/phrases.json';

const UNKNOWN = 'unknown';
const ENT = 'ent';
const MIN_CONFIDENCE = 0.55;
const MIN_MARGIN = 0.04;
const MIN_NAME_MATCH = 0.84;
const GENERIC_DISCOUNT = 0.9;
const GENERIC = new Set(['open_card', 'ask_card', 'read_list']);
const STOP = new Set(phrases.stop);
const FILLER = new Set(phrases.filler);
const GENERIC_NAME_WORDS = new Set(phrases.genericNameWords);
const SYNONYMS = new Map(phrases.synonyms as [string, string][]);

type Found = AssistantMatch & { from: number; to: number };

function words(raw: string): string[] {
  let s = ` ${raw.toLowerCase().replace(/[’‘`]/g, "'")} `;
  for (const [from, to] of phrases.contractions) s = s.replaceAll(from, to);
  s = s.replace(/(\p{L})'s\b/gu, '$1').replaceAll("'", '').replace(/[^\p{L}\p{N}]+/gu, ' ');
  s = ` ${s.trim()} `;
  for (const pad of phrases.padding) s = s.replaceAll(` ${pad}`, ' ');
  const out = s.trim().split(' ').filter(Boolean).flatMap((w) => (SYNONYMS.get(w) ?? w).split(' '));
  const kept = out.filter((w) => !FILLER.has(w));
  return kept.length ? kept : out;
}

function stem(w: string): string {
  if (w.length <= 3) return w;
  if (w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.endsWith('sses') || (w.endsWith('ses') && w.length > 4)) return w.slice(0, -2);
  return /s$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w;
}
const stems = (all: string[]) => all.map(stem);

/** Words, word pairs and letter triples, and how much each counts. */
function features(stemmed: string[]): Map<string, number> {
  const out = new Map<string, number>();
  const put = (key: string, weight: number) => out.set(key, Math.max(out.get(key) ?? 0, weight));
  for (const s of stemmed) {
    put(`w:${s}`, s === ENT ? 1.2 : 1);
    if (s.length < 4 || s === ENT) continue;
    const padded = `#${s}#`;
    for (let i = 0; i + 3 <= padded.length; i++) put(`c:${padded.slice(i, i + 3)}`, 0.3);
  }
  for (let i = 0; i + 1 < stemmed.length; i++) put(`b:${stemmed[i]}_${stemmed[i + 1]}`, 0.8);
  return out;
}

const all = (phrases.examples as [string, string[]][]).flatMap(([intent, list]) => list.map((one) => ({ intent, features: features(stems(words(one))) })));
const seen = new Map<string, number>();
for (const one of all) for (const key of one.features.keys()) seen.set(key, (seen.get(key) ?? 0) + 1);
const IDF = new Map([...seen].map(([key, count]) => [key, Math.log((all.length + 1) / (count + 1)) + 1]));
const MAX_IDF = Math.max(...IDF.values());
const weigh = (from: Map<string, number>) => new Map([...from].flatMap(([key, w]): [string, number][] => (IDF.has(key) ? [[key, w * IDF.get(key)!]] : [])));
const squares = (vector: Map<string, number>) => [...vector.values()].reduce((sum, w) => sum + w * w, 0);
const CORPUS = all.map(({ intent, features: from }) => {
  const vector = weigh(from);
  return { intent, vector, norm: Math.sqrt(squares(vector)) };
});

function scores(stemmed: string[]): Map<string, number> {
  const from = features(stemmed);
  const vector = weigh(from);
  let unknown = 0;
  for (const [key, w] of from) if (key.startsWith('w:') && !IDF.has(key)) unknown += (w * MAX_IDF) ** 2;
  const norm = Math.sqrt(squares(vector) + unknown);
  const best = new Map<string, number>();
  if (norm === 0) return best;
  for (const example of CORPUS) {
    let dot = 0;
    for (const [key, w] of vector) dot += w * (example.vector.get(key) ?? 0);
    const cosine = dot / (norm * example.norm);
    if (cosine > (best.get(example.intent) ?? 0)) best.set(example.intent, cosine);
  }
  return best;
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (__, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function alike(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 2) return 0;
  return 1 - editDistance(a, b) / Math.max(a.length, b.length);
}

function findMatches(question: string[], entities: AssistantEntity[]): Found[] {
  const found: Found[] = [];
  for (const { kind, id, names } of entities) {
    let best: Found | null = null;
    const offer = (name: string, score: number, least: number, from: number, to: number) => {
      if (score >= least && (!best || score > best.score)) best = { kind, id, name, score, from, to };
    };
    for (const name of names) {
      const named = stems(words(name));
      if (named.length === 0) continue;
      const joined = named.join(' ');
      for (let len = Math.max(1, named.length - 1); len <= Math.min(4, named.length + 1, question.length); len++) {
        for (let from = 0; from + len <= question.length; from++) {
          const span = question.slice(from, from + len);
          if (!span.every((w) => STOP.has(w))) offer(name, alike(span.join(' '), joined) * (len === named.length ? 1 : 0.95), MIN_NAME_MATCH, from, from + len);
        }
      }
      if (named.length < 2) continue;
      for (const word of named) {
        if (GENERIC_NAME_WORDS.has(word) || STOP.has(word) || word.length < 4) continue;
        question.forEach((w, i) => offer(name, alike(w, word) * 0.9, MIN_NAME_MATCH * 0.9, i, i + 1));
      }
    }
    if (best) found.push(best);
  }
  return found.sort((a, b) => b.score - a.score);
}

function understand(question: string, json: string): string {
  const stemmed = stems(words(question));
  if (stemmed.length === 0 || stemmed.length > 24) return JSON.stringify({ intent: UNKNOWN, confidence: 0, matches: [] });
  const matches = findMatches(stemmed, JSON.parse(json) as AssistantEntity[]);
  const covered = (i: number) => matches.some((m) => i >= m.from && i < m.to);
  const masked = stemmed.map((w, i) => (covered(i) ? ENT : w)).filter((w, i, list) => w !== ENT || list[i - 1] !== ENT);
  const plain = scores(stemmed);
  const named = matches.length ? scores(masked) : plain;
  const ranked = phrases.examples
    .map(([name]) => name as string)
    .map((name) => ({ name, score: Math.max(plain.get(name) ?? 0, named.get(name) ?? 0) * (GENERIC.has(name) ? GENERIC_DISCOUNT : 1) }))
    .sort((a, b) => b.score - a.score);
  const [top, next] = ranked;
  const list = matches.some((m) => m.kind === 'list' || m.kind === 'note') ? 'read_list' : 'ask_card';
  let intent = top.name;
  if (top.score < MIN_CONFIDENCE) intent = UNKNOWN;
  else if (top.score - next.score < MIN_MARGIN) intent = [top.name, next.name].sort().join() === 'ask_card,read_list' ? list : UNKNOWN;
  if (intent === UNKNOWN && matches.length > 0 && stemmed.every((w, i) => covered(i) || STOP.has(w))) intent = list;
  if ((intent === 'open_card' || intent === 'ask_card') && matches.length === 0) intent = UNKNOWN;
  return JSON.stringify({ intent, confidence: top.score, matches, via: 'rules', alternatives: [] });
}

export default absent({
  voiceAvailable: now(false), startListening: now(false), stopListening: now(false), cancelListening: now(false),
  understand, embeddingState: now('null'), enableEmbedding: now(false), disableEmbedding: now(false),
});
