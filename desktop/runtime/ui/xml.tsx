/** XML in colour: an editor, and the same colouring for XML that's only read. */
import { createElement, useRef } from 'react';
import { Text } from 'react-native';

import { useColors } from '@/hooks/useColors';

type Kind = 'text' | 'comment' | 'mark' | 'tag' | 'name' | 'value';

/** Comments and CDATA, a tag's start, an attribute with its value, a tag's end. Anything else is words. */
const PIECES = /(<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$))|(<[/?!]?)([\w:.-]*)|([\w:.-]+)(\s*=\s*)("[^"<]*"?|'[^'<]*'?)|([/?]?>)/g;

export function pieces(xml: string): [Kind, string][] {
  const found: [Kind, string][] = [];
  let from = 0;
  /** An attribute is only one inside a tag: `a="b"` in words is words. */
  let inside = false;
  for (const match of xml.matchAll(PIECES)) {
    const [all, comment, open, tag, name, equals, value, close] = match;
    if (name && !inside) continue;
    if (close && !inside) continue;
    if (match.index > from) found.push(['text', xml.slice(from, match.index)]);
    from = match.index + all.length;
    if (comment) found.push(['comment', comment]);
    else if (open) {
      found.push(['mark', open], ['tag', tag]);
      inside = true;
    } else if (name) found.push(['name', name], ['mark', equals], ['value', value]);
    else {
      found.push(['mark', close]);
      inside = false;
    }
  }
  if (from < xml.length) found.push(['text', xml.slice(from)]);
  return found;
}

function usePaints(): Record<Kind, string> {
  const colors = useColors();
  return { text: colors.text, comment: colors.textFaint, mark: colors.textMuted, tag: colors.accent, name: '#8FD3FF', value: '#FFC48A' };
}

/** Inside a Text, which gives it its font. */
export function Coloured({ xml }: { xml: string }) {
  const paints = usePaints();
  return pieces(xml).map(([kind, words], i) => <Text key={i} style={{ color: paints[kind] }}>{words}</Text>);
}

const LETTERS = { margin: 0, padding: 12, border: 0, fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 12, lineHeight: '18px', whiteSpace: 'pre', tabSize: 2, letterSpacing: 0 } as const;
const FILL = { position: 'absolute', inset: 0, width: '100%', height: '100%', boxSizing: 'border-box' } as const;

/** A textarea whose own letters can't be seen, over the same letters in colour. */
export function XmlEditor({ value, onChange, label }: { value: string; onChange: (xml: string) => void; label: string }) {
  const paints = usePaints();
  const behind = useRef<HTMLPreElement>(null);
  return createElement(
    'div',
    { style: { position: 'relative', flex: 1, minHeight: 240 } },
    createElement(
      'pre',
      { ref: behind, 'aria-hidden': true, style: { ...LETTERS, ...FILL, overflow: 'hidden', pointerEvents: 'none' } },
      // A last line with nothing on it has no height in a pre, and would leave the two out of step.
      pieces(`${value}\n `).map(([kind, words], i) => createElement('span', { key: i, style: { color: paints[kind] } }, words)),
    ),
    createElement('textarea', {
      value,
      'aria-label': label,
      spellCheck: false,
      autoCapitalize: 'none',
      autoCorrect: 'off',
      wrap: 'off',
      onChange: (e: { target: HTMLTextAreaElement }) => onChange(e.target.value),
      onScroll: (e: { currentTarget: HTMLTextAreaElement }) => {
        if (!behind.current) return;
        behind.current.scrollTop = e.currentTarget.scrollTop;
        behind.current.scrollLeft = e.currentTarget.scrollLeft;
      },
      style: { ...LETTERS, ...FILL, color: 'transparent', caretColor: paints.text, background: 'transparent', resize: 'none', outline: 'none', overflow: 'auto' },
    }),
  );
}
