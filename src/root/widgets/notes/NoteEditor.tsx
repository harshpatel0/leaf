import {
  Bold,
  Code,
  FileDown,
  FileText,
  Heading,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  Share2,
  Strikethrough,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type NativeSyntheticEvent,
  type TextInputSelectionChangeEventData,
  type TextLayoutEventData,
} from 'react-native';

import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { exportNote, shareNote } from '@/root/widgets/notes/exportNote';
import { sharePdf } from '@/root/widgets/notes/pdf';
import { markdownNodes, type MarkdownTheme } from '@/root/widgets/notes/MarkdownText';
import { continueList, makeLink, titleOf, toggleInline, toggleLine, type Edit, type LineFormat, type Sel } from '@/root/widgets/notes/markdown';
import { Surface } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';

const SAVE_DELAY_MS = 500;
const POPUP_HEIGHT = 40;
const POPUP_WIDTH = 232;

interface MeasuredLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where, inside the editor, the selection starts - found by laying the same styled text out in a hidden
 * Text (a TextInput won't say where its caret is). Falls back to the top.
 */
function selectionAnchor(lines: MeasuredLine[], start: number): { x: number; y: number; height: number } {
  let seen = 0;
  for (const line of lines) {
    const length = line.text.length;
    if (start < seen + length || line === lines[lines.length - 1]) {
      const within = length > 0 ? Math.min(1, Math.max(0, (start - seen) / length)) : 0;
      return { x: line.x + within * line.width, y: line.y, height: line.height };
    }
    seen += length;
  }
  return { x: 0, y: 0, height: 24 };
}

/**
 * The note's editor: Markdown shown styled as you type (the syntax stays, dimmed), a toolbar along the
 * bottom of the card, and a small bar over the text you've selected.
 */
export function NoteEditor({
  saved,
  fullscreen,
  autoFocus,
  onSave,
  onBlur,
}: {
  saved: string;
  fullscreen: boolean;
  autoFocus?: boolean;
  onSave: (text: string) => void;
  onBlur?: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(saved);
  const [sel, setSel] = useState<Sel>({ start: 0, end: 0 });
  /** A selection we set ourselves (after a format): handed to the input once. */
  const [forced, setForced] = useState<Sel | null>(null);
  const [width, setWidth] = useState(0);
  const [lines, setLines] = useState<MeasuredLine[]>([]);
  const [focused, setFocused] = useState(false);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(text);
  const saveRef = useRef(onSave);
  useEffect(() => {
    saveRef.current = onSave;
  });

  // Pick up edits made elsewhere (the same card open full screen) when not mid-typing.
  useEffect(() => {
    if (!pending.current) {
      setText(saved);
      latest.current = saved;
    }
  }, [saved]);

  // Flush unsaved typing when the editor goes away (closed, or another page picked).
  useEffect(
    () => () => {
      if (pending.current) {
        clearTimeout(pending.current);
        saveRef.current(latest.current);
      }
    },
    [],
  );

  const size = fullscreen ? 18 : 16;
  const lineHeight = fullscreen ? 26 : 23;
  const theme: MarkdownTheme = useMemo(
    () => ({
      text: colors.text,
      muted: colors.textMuted,
      faint: colors.textFaint,
      accent: colors.accent,
      regular: fonts.regular,
      bold: fonts.bold,
      size,
    }),
    [colors.text, colors.textMuted, colors.textFaint, colors.accent, fonts.regular, fonts.bold, size],
  );
  // The lines the caret is on show their syntax; the others read as rendered Markdown. Only the line numbers
  // matter (not every caret move), so moving along a line doesn't redraw the text.
  const firstLine = focused ? text.slice(0, sel.start).split('\n').length - 1 : -1;
  const lastLine = focused ? text.slice(0, sel.end).split('\n').length - 1 : -1;
  const active = useMemo(() => {
    const set = new Set<number>();
    for (let n = firstLine; n <= lastLine && n >= 0; n += 1) set.add(n);
    return set;
  }, [firstLine, lastLine]);
  const nodes = useMemo(() => markdownNodes(text, theme, true, active), [text, theme, active]);

  const commit = (next: string) => {
    setText(next);
    latest.current = next;
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => {
      pending.current = null;
      saveRef.current(latest.current);
    }, SAVE_DELAY_MS);
  };

  const onChange = (typed: string) => {
    // Enter on a list line carries the list on.
    const continued = continueList(latest.current, typed, sel.start);
    if (continued) {
      commit(continued.text);
      setForced(continued.sel);
      setSel(continued.sel);
    } else {
      commit(typed);
    }
  };

  const onSelection = (e: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
    const { start, end } = e.nativeEvent.selection;
    setSel({ start, end });
    setForced(null);
  };

  const apply = (edit: Edit) => {
    haptics.step();
    commit(edit.text);
    setSel(edit.sel);
    setForced(edit.sel);
  };
  const inline = (mark: string) => apply(toggleInline(latest.current, sel, mark));
  const line = (format: LineFormat) => apply(toggleLine(latest.current, sel, format));
  const link = () => apply(makeLink(latest.current, sel));

  const doExport = async () => {
    haptics.step();
    const result = await exportNote(titleOf(latest.current, 'Note'), latest.current);
    toast(result.ok ? `Saved to ${result.where}` : `Couldn’t export: ${result.reason}`, true);
  };
  const doShare = () => {
    haptics.step();
    void shareNote(titleOf(latest.current, 'Note'), latest.current);
  };
  const doPdf = async () => {
    haptics.step();
    const result = await sharePdf(latest.current, { accent: colors.accent, accentInk: colors.accentInk }, 'app', useUiStore.getState().fontFamily);
    if (!result.ok) toast(`Couldn’t make the PDF: ${result.reason}`, true);
  };

  const hasSelection = focused && sel.end > sel.start;
  const anchor = hasSelection ? selectionAnchor(lines, sel.start) : null;
  const popupLeft = anchor ? Math.min(Math.max(0, anchor.x - POPUP_WIDTH / 2), Math.max(0, width - POPUP_WIDTH)) : 0;
  // Above the line the selection starts on - or just under it when there is no room above.
  const popupTop = anchor ? (anchor.y - POPUP_HEIGHT - 6 >= 0 ? anchor.y - POPUP_HEIGHT - 6 : anchor.y + anchor.height + 6) : 0;

  const textStyle = { fontSize: size, lineHeight, fontFamily: fonts.regular, color: colors.text, padding: 0 };

  return (
    <View style={styles.wrap}>
      <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        <TextInput
          multiline
          onChangeText={onChange}
          onSelectionChange={onSelection}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          selection={forced ?? undefined}
          autoFocus={autoFocus}
          placeholder="Write something…"
          placeholderTextColor={colors.textFaint}
          textAlignVertical="top"
          style={[styles.input, fullscreen && styles.inputFull, textStyle]}
        >
          {nodes}
        </TextInput>

        {/* The same text, unseen, only to learn where the selection sits. */}
        {hasSelection ? (
          <Text
            pointerEvents="none"
            style={[styles.measure, textStyle]}
            onTextLayout={(e: NativeSyntheticEvent<TextLayoutEventData>) => setLines(e.nativeEvent.lines)}
          >
            {nodes}
          </Text>
        ) : null}

        {anchor ? (
          <Surface material="sheet" radius={20} style={[styles.popup, { top: popupTop, left: popupLeft, width: POPUP_WIDTH }]}>
            <ToolButton onPress={() => inline('**')} label="Bold"><Bold size={17} color={colors.text} /></ToolButton>
            <ToolButton onPress={() => inline('*')} label="Italic"><Italic size={17} color={colors.text} /></ToolButton>
            <ToolButton onPress={() => inline('~~')} label="Strikethrough"><Strikethrough size={17} color={colors.text} /></ToolButton>
            <ToolButton onPress={() => inline('`')} label="Code"><Code size={17} color={colors.text} /></ToolButton>
            <ToolButton onPress={link} label="Link"><Link size={17} color={colors.text} /></ToolButton>
            <ToolButton onPress={() => line('heading')} label="Heading"><Heading size={17} color={colors.text} /></ToolButton>
          </Surface>
        ) : null}
      </View>

      {/* Along the bottom of the card. Taps here must not take the keyboard away. */}
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolbar}>
        <ToolButton onPress={() => inline('**')} label="Bold"><Bold size={18} color={colors.text} /></ToolButton>
        <ToolButton onPress={() => inline('*')} label="Italic"><Italic size={18} color={colors.text} /></ToolButton>
        <ToolButton onPress={() => inline('~~')} label="Strikethrough"><Strikethrough size={18} color={colors.text} /></ToolButton>
        <ToolButton onPress={() => line('heading')} label="Heading"><Heading size={18} color={colors.text} /></ToolButton>
        <ToolButton onPress={() => line('bullet')} label="Bulleted list"><List size={18} color={colors.text} /></ToolButton>
        <ToolButton onPress={() => line('number')} label="Numbered list"><ListOrdered size={18} color={colors.text} /></ToolButton>
        <ToolButton onPress={() => line('todo')} label="Task list"><ListChecks size={18} color={colors.text} /></ToolButton>
        <ToolButton onPress={() => line('quote')} label="Quote"><Quote size={18} color={colors.text} /></ToolButton>
        <ToolButton onPress={() => inline('`')} label="Code"><Code size={18} color={colors.text} /></ToolButton>
        <ToolButton onPress={link} label="Link"><Link size={18} color={colors.text} /></ToolButton>
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <ToolButton onPress={() => void doExport()} label="Export as Markdown"><FileDown size={18} color={colors.accent} /></ToolButton>
        <ToolButton onPress={doShare} label="Share"><Share2 size={18} color={colors.accent} /></ToolButton>
        <ToolButton onPress={() => void doPdf()} label="Share as PDF"><FileText size={18} color={colors.accent} /></ToolButton>
      </ScrollView>
    </View>
  );
}

function ToolButton({ onPress, label, children }: { onPress: () => void; label: string; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} hitSlop={4} style={styles.tool}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  input: {
    minHeight: 110,
  },
  inputFull: {
    minHeight: 420,
  },
  measure: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    opacity: 0,
  },
  popup: {
    position: 'absolute',
    height: POPUP_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 4,
    elevation: 6,
    zIndex: 5,
  },
  toolbar: {
    alignItems: 'center',
    gap: 2,
    paddingVertical: 2,
  },
  tool: {
    width: 38,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 20,
    marginHorizontal: 6,
  },
});
