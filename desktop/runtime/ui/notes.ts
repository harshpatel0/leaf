/** What Leaf would ignore or turn down in an answer: what `bun tools/check-cards.ts` says. */
import { FormatError, parseActions, parseCard, parseDescription, parseGlance, parseMore, parseOptions, parsePage, parseReply, parseStored, withNotes } from '@/external/format';
import type { LeafRequest, Route } from '@/external/question';

const BY_PART = { page: parsePage, ataglance: parseGlance, more: parseMore, options: parseOptions, data: parseStored };

export function notesOn(xml: string, route: Route | null, request: LeafRequest): string[] {
  const part = route?.[1];
  const parse: (text: string) => unknown = !route ? parseDescription : !part ? parseCard : part === 'assistant' ? (request.ask === 'actions' ? parseActions : parseReply) : BY_PART[part];
  try {
    return withNotes(() => parse(xml)).notes.map(({ line, text }) => `Line ${line}: ${text}`);
  } catch (e) {
    return [e instanceof FormatError || e instanceof Error ? e.message : 'It couldn’t be read.'];
  }
}
