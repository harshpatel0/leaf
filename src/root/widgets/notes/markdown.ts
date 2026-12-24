/**
 * The small slice of Markdown Notes understands. A note is stored as plain Markdown text (so it exports as
 * a normal .md file); the editor shows it styled while keeping every character, markers included, so the
 * caret and selection line up with the stored text.
 *
 *   # to ######        headings (six levels)
 *   - / * / 1.        lists          - [ ] / - [x]   tasks        >   quote
 *   **bold**  *italic*  ~~strike~~  `code`  [label](url)
 */

export type BlockKind = 'text' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'bullet' | 'number' | 'todo' | 'done' | 'quote';

interface Block {
  kind: BlockKind;
  /** Length of the marker at the start of the line ("- [ ] ", "## "). */
  prefix: number;
}

const BLOCKS: [RegExp, BlockKind][] = [
  [/^###### /, 'h6'],
  [/^##### /, 'h5'],
  [/^#### /, 'h4'],
  [/^### /, 'h3'],
  [/^## /, 'h2'],
  [/^# /, 'h1'],
  [/^- \[ \] /, 'todo'],
  [/^- \[[xX]\] /, 'done'],
  [/^[-*] /, 'bullet'],
  [/^\d+\. /, 'number'],
  [/^> /, 'quote'],
];

export function blockOf(line: string): Block {
  for (const [pattern, kind] of BLOCKS) {
    const match = pattern.exec(line);
    if (match) return { kind, prefix: match[0].length };
  }
  return { kind: 'text', prefix: 0 };
}

type SpanStyle = 'bold' | 'italic' | 'strike' | 'code' | 'link';

export interface Span {
  text: string;
  style?: SpanStyle;
  /** Syntax (the ** around bold): shown dimmed while editing, left out when reading. */
  marker?: boolean;
}

const INLINE = /(\*\*[^*\n]+\*\*|~~[^~\n]+~~|`[^`\n]+`|\*[^*\s](?:[^*\n]*[^*\s])?\*|\[[^\]\n]+\]\([^)\n]*\))/g;

/** A line's text cut into styled spans; joined, they give the line back exactly. */
export function inlineSpans(text: string): Span[] {
  const out: Span[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const token = match[0];
    const at = match.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at) });
    last = at + token.length;
    const wrap = (open: string, close: string, style: SpanStyle) => {
      out.push({ text: open, marker: true });
      out.push({ text: token.slice(open.length, token.length - close.length), style });
      out.push({ text: close, marker: true });
    };
    if (token.startsWith('**')) wrap('**', '**', 'bold');
    else if (token.startsWith('~~')) wrap('~~', '~~', 'strike');
    else if (token.startsWith('`')) wrap('`', '`', 'code');
    else if (token.startsWith('*')) wrap('*', '*', 'italic');
    else {
      const close = token.indexOf('](');
      out.push({ text: '[', marker: true });
      out.push({ text: token.slice(1, close), style: 'link' });
      out.push({ text: token.slice(close), marker: true });
    }
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export interface Sel {
  start: number;
  end: number;
}

export interface Edit {
  text: string;
  sel: Sel;
}

/** Wraps the selection in `mark` (**, *, ~~, `) - or takes it off if it's already wrapped. No selection: a pair, caret between. */
export function toggleInline(text: string, sel: Sel, mark: string): Edit {
  const { start, end } = sel;
  const before = text.slice(0, start);
  const chosen = text.slice(start, end);
  const after = text.slice(end);
  const n = mark.length;
  const outside = before.endsWith(mark) && after.startsWith(mark) && !(mark === '*' && before.endsWith('**'));
  if (outside && start >= n) {
    return { text: before.slice(0, -n) + chosen + after.slice(n), sel: { start: start - n, end: end - n } };
  }
  if (chosen.length >= 2 * n && chosen.startsWith(mark) && chosen.endsWith(mark) && !(mark === '*' && chosen.startsWith('**'))) {
    const inner = chosen.slice(n, chosen.length - n);
    return { text: before + inner + after, sel: { start, end: start + inner.length } };
  }
  return { text: before + mark + chosen + mark + after, sel: { start: start + n, end: end + n } };
}

/** Turns the selection into a link: [text](url), with `url` selected ready to type over. */
export function makeLink(text: string, sel: Sel): Edit {
  const chosen = text.slice(sel.start, sel.end) || 'link';
  const url = 'url';
  const made = `[${chosen}](${url})`;
  const urlStart = sel.start + chosen.length + 3;
  return { text: text.slice(0, sel.start) + made + text.slice(sel.end), sel: { start: urlStart, end: urlStart + url.length } };
}

export type LineFormat = 'heading' | 'bullet' | 'number' | 'todo' | 'quote';

const KIND_OF: Record<Exclude<LineFormat, 'heading'>, BlockKind> = { bullet: 'bullet', number: 'number', todo: 'todo', quote: 'quote' };

/** Sets (or, if every line already has it, removes) a line format on the lines the selection touches. */
export function toggleLine(text: string, sel: Sel, format: LineFormat): Edit {
  // (lastIndexOf reads -1 as 0, which would find a newline at the very start.)
  const first = sel.start === 0 ? 0 : text.lastIndexOf('\n', sel.start - 1) + 1;
  const stop = text.indexOf('\n', Math.max(sel.end, sel.start));
  const last = stop === -1 ? text.length : stop;
  const lines = text.slice(first, last).split('\n');
  const blocks = lines.map(blockOf);

  let prefixFor: (i: number) => string;
  if (format === 'heading') {
    // Each tap goes one level deeper (six in all), then back to plain.
    const next = { text: '# ', h1: '## ', h2: '### ', h3: '#### ', h4: '##### ', h5: '###### ', h6: '' } as Record<string, string>;
    const to = next[blocks[0].kind] ?? '# ';
    prefixFor = () => to;
  } else {
    const kind = KIND_OF[format];
    const all = blocks.every((b) => b.kind === kind || (kind === 'todo' && b.kind === 'done'));
    prefixFor = (i) => (all ? '' : format === 'bullet' ? '- ' : format === 'number' ? `${i + 1}. ` : format === 'todo' ? '- [ ] ' : '> ');
  }

  const changed = lines.map((line, i) => prefixFor(i) + line.slice(blocks[i].prefix));
  const delta = (i: number) => prefixFor(i).length - blocks[i].prefix;
  const total = lines.reduce((sum, _line, i) => sum + delta(i), 0);
  return {
    text: text.slice(0, first) + changed.join('\n') + text.slice(last),
    sel: { start: Math.max(first, sel.start + delta(0)), end: Math.max(first, sel.end + total) },
  };
}

/**
 * Pressing Enter at the end of a list line starts the next item (an empty item ends the list). `next` is the
 * text after the keypress, `prev` before it (and `caret` where the caret was); null when it wasn't that.
 */
export function continueList(prev: string, next: string, caret?: number): Edit | null {
  if (next.length !== prev.length + 1) return null;
  let at = 0;
  while (at < prev.length && prev[at] === next[at]) at += 1;
  // With another line below, the text alone can't tell which of the newlines in a row is the new one: the caret can.
  if (caret !== undefined && caret < at && /^\n+$/.test(next.slice(caret, at + 1))) at = caret;
  if (next[at] !== '\n' || next.slice(0, at) + next.slice(at + 1) !== prev) return null;
  const lineStart = next.lastIndexOf('\n', at - 1) + 1;
  const line = next.slice(lineStart, at);
  const block = blockOf(line);
  if (!['bullet', 'number', 'todo', 'done', 'quote'].includes(block.kind)) return null;
  if (line.slice(block.prefix).trim() === '') {
    // An empty item: the marker goes and the list is over.
    return { text: prev.slice(0, lineStart) + prev.slice(at), sel: { start: lineStart, end: lineStart } };
  }
  let marker = line.slice(0, block.prefix);
  if (block.kind === 'number') marker = `${parseInt(marker, 10) + 1}. `;
  if (block.kind === 'done') marker = '- [ ] ';
  const after = at + 1 + marker.length;
  return { text: next.slice(0, at + 1) + marker + next.slice(at + 1), sel: { start: after, end: after } };
}

/** The note's first line as plain words: no #, list marker, quote mark or inline syntax. */
export function plainTitle(text: string, fallback: string): string {
  const first = text.split('\n').find((line) => line.trim()) ?? '';
  const plain = first
    .replace(/^\s*(#{1,6}\s+|[-*] (\[[ xX]\] )?|\d+\. |> )/, '')
    .replace(/(\*\*|~~|`|\*)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim();
  return plain || fallback;
}

/** A name for the exported file: the note's first line, stripped of Markdown, safe for a file name. */
export function titleOf(text: string, fallback: string): string {
  return plainTitle(text, fallback).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || fallback;
}
