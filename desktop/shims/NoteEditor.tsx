import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { toggleInline } from '@/root/widgets/notes/markdown';

const SAVE_MS = 400;

/** Leaf's note editor styles Markdown inside the text box, which only Android can do. Here it's the plain Markdown, with Ctrl/⌘ B and I. */
export function NoteEditor({ saved, fullscreen, autoFocus, onSave, onBlur }: {
  saved: string;
  fullscreen: boolean;
  autoFocus?: boolean;
  onSave: (text: string) => void;
  onBlur?: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(saved);
  const box = useRef<HTMLTextAreaElement>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(text);
  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  });

  const flush = () => {
    if (!pending.current) return;
    clearTimeout(pending.current);
    pending.current = null;
    save.current(latest.current);
  };
  const change = (next: string) => {
    setText(next);
    latest.current = next;
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(flush, SAVE_MS);
  };

  // Changed on the phone, and not being typed in here.
  useEffect(() => {
    if (pending.current) return;
    setText(saved);
    latest.current = saved;
  }, [saved]);
  // Closed, or another page picked, mid-typing.
  useEffect(() => () => flush(), []);
  // As tall as what's in it.
  useEffect(() => {
    if (!box.current) return;
    box.current.style.height = 'auto';
    box.current.style.height = `${box.current.scrollHeight}px`;
  }, [text]);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const mark = event.ctrlKey || event.metaKey ? { b: '**', i: '*' }[event.key.toLowerCase()] : undefined;
    if (!mark) return;
    event.preventDefault();
    const area = event.currentTarget;
    const edit = toggleInline(latest.current, { start: area.selectionStart, end: area.selectionEnd }, mark);
    change(edit.text);
    requestAnimationFrame(() => area.setSelectionRange(edit.sel.start, edit.sel.end));
  };

  return (
    <textarea
      ref={box}
      value={text}
      autoFocus={autoFocus}
      placeholder="Write something…"
      onChange={(event) => change(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => {
        flush();
        onBlur?.();
      }}
      style={{
        background: 'none', border: 0, padding: 0, resize: 'none', overflow: 'hidden', width: '100%', minHeight: fullscreen ? 400 : 96,
        color: colors.text, fontFamily: fonts.regular, fontSize: 16, lineHeight: '24px',
      }}
    />
  );
}
