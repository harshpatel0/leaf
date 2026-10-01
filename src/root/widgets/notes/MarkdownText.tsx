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

const HEADING_SCALE: Partial<Record<BlockKind, number>> = { h1: 1.45, h2: 1.28, h3: 1.12 };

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
 * The note as nested Text. `edit`: every character of the Markdown is kept (syntax dimmed) so the pieces
 * join back to exactly the stored text - what a TextInput needs. Otherwise: just the formatted note.
 */
export function markdownNodes(text: string, theme: MarkdownTheme, edit: boolean): React.ReactNode[] {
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
    return (
      <Text key={i} style={lineStyle}>
        {block.prefix > 0 ? (
          <Text style={{ color: edit ? theme.faint : theme.accent, textDecorationLine: 'none' }}>{edit ? raw : readingPrefix(block.kind, raw)}</Text>
        ) : null}
        {spans.map((span, s) =>
          !edit && span.marker ? null : (
            <Text key={s} style={span.marker ? { color: theme.faint } : spanStyle(span, theme)}>
              {span.text}
            </Text>
          ),
        )}
        {i < lines.length - 1 ? '\n' : ''}
      </Text>
    );
  });
}
