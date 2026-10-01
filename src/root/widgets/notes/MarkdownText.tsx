import { Text, type TextStyle } from 'react-native';

import { blockOf, inlineSpans, type BlockKind, type Span } from '@/root/widgets/notes/markdown';

export interface MarkdownTheme {
  text: string;
  muted: string;
  faint: string;
  accent: string;
  regular: string;
  bold: string;
  /** The base size the note is written in. */
  size: number;
}

const HEADING_SCALE: Partial<Record<BlockKind, number>> = { h1: 1.45, h2: 1.3, h3: 1.17, h4: 1.08, h5: 1, h6: 0.9 };

/** A character that stays in the text (so the caret still lines up) but can't be seen: a speck of nothing. */
const HIDDEN: TextStyle = { fontSize: 1, color: 'transparent', letterSpacing: 0, textDecorationLine: 'none' };

const isHeading = (kind: BlockKind) => kind === 'h1' || kind === 'h2' || kind === 'h3' || kind === 'h4' || kind === 'h5' || kind === 'h6';

function spanStyle(span: Span, theme: MarkdownTheme): TextStyle | undefined {
  switch (span.style) {
    case 'bold':
      return { fontFamily: theme.bold };
    case 'italic':
      return { fontStyle: 'italic' };
    case 'strike':
      return { textDecorationLine: 'line-through', color: theme.muted };
    case 'code':
      return { fontFamily: 'monospace', backgroundColor: 'rgba(127,127,127,0.22)' };
    case 'link':
      return { color: theme.accent, textDecorationLine: 'underline' };
    default:
      return undefined;
  }
}

/** Reading mode swaps list markers for glyphs; the editor keeps every character. */
function readingPrefix(kind: BlockKind, raw: string): string {
  switch (kind) {
    case 'bullet':
      return '•  ';
    case 'todo':
      return '☐  ';
    case 'done':
      return '☑  ';
    case 'quote':
      return '▍ ';
    case 'number':
      return raw;
    default:
      return '';
  }
}

/**
 * The note as nested Text. `edit`: every character of the Markdown is kept so the pieces join back to exactly
 * the stored text - what a TextInput needs. Otherwise: just the formatted note.
 *
 * While editing, `active` is the lines the caret is on: they show their syntax (dimmed) so it can be edited;
 * every other line reads as rendered Markdown - its #s and ** shrunk to nothing, though still in the text.
 * Without `active` (not editing), nothing shows syntax.
 */
export function markdownNodes(text: string, theme: MarkdownTheme, edit: boolean, active?: ReadonlySet<number>): React.ReactNode[] {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const block = blockOf(line);
    const raw = line.slice(0, block.prefix);
    const body = line.slice(block.prefix);
    const scale = HEADING_SCALE[block.kind];
    const lineStyle: TextStyle = {
      ...(scale ? { fontSize: theme.size * scale, fontFamily: theme.bold, color: theme.text } : null),
      ...(block.kind === 'quote' ? { color: theme.muted, fontStyle: 'italic' } : null),
      ...(block.kind === 'done' ? { color: theme.faint, textDecorationLine: 'line-through' } : null),
    };
    const spans = inlineSpans(body);
    // Editing a line shows its syntax; the rest of the lines are rendered.
    const showSyntax = edit && !!active?.has(i);
    const rendered = edit && !showSyntax;
    return (
      <Text key={i} style={lineStyle}>
        {block.prefix > 0 ? (
          <Text
            style={
              rendered && isHeading(block.kind)
                ? HIDDEN
                : { color: edit ? (rendered ? theme.accent : theme.faint) : theme.accent, textDecorationLine: 'none' }
            }
          >
            {edit ? raw : readingPrefix(block.kind, raw)}
          </Text>
        ) : null}
        {spans.map((span, s) =>
          !edit && span.marker ? null : (
            <Text key={s} style={span.marker ? (rendered ? HIDDEN : { color: theme.faint }) : spanStyle(span, theme)}>
              {span.text}
            </Text>
          ),
        )}
        {i < lines.length - 1 ? '\n' : ''}
      </Text>
    );
  });
}
