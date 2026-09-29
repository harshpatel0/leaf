import { NotePencil } from 'phosphor-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PageTabs, pageLabel } from '@/root/PageTabs';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';

export interface NotePage {
  id: string;
  text: string;
}

interface NotesData {
  /** Before pages: the one note. Read as page 1. */
  text?: string;
  pages?: NotePage[];
  /** Index of the page showing. */
  page?: number;
}

const SAVE_DELAY_MS = 500;

/** The card's pages — an old single note reads as page 1. */
export function notePages(data: NotesData): NotePage[] {
  return data.pages && data.pages.length > 0 ? data.pages : [{ id: 'p0', text: data.text ?? '' }];
}

function currentIndex(data: NotesData, pages: NotePage[]): number {
  return Math.min(Math.max(0, data.page ?? 0), pages.length - 1);
}

/** A new page holding `text`, shown — for the "note …" command. */
export function withNewPage(data: NotesData, text: string): Partial<NotesData> {
  const pages = notePages(data);
  // An empty first page (a brand-new card) just takes the text.
  if (pages.length === 1 && !pages[0].text.trim()) return { pages: [{ ...pages[0], text }], page: 0, text: undefined };
  return { pages: [...pages, { id: `p_${Date.now()}`, text }], page: pages.length, text: undefined };
}

/** Notes, in pages. Collapsed shows the page's first lines; expanded (or full screen) edits it. */
function NotesBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as NotesData;
  const pages = notePages(data);
  const index = currentIndex(data, pages);
  const page = pages[index];
  const colors = useColors();
  const [editing, setEditing] = useState(false);
  const showEditor = expanded || editing;

  // Pages are always written whole (and the old single `text` dropped).
  const savePage = (id: string, text: string) => {
    // From the store, not this render: a page just added or removed must survive the save.
    const fresh = useRootStore.getState().cards.find((c) => c.id === card.id);
    if (!fresh) return;
    const latest = notePages(fresh.data as NotesData);
    update({ pages: latest.map((p) => (p.id === id ? { ...p, text } : p)), text: undefined });
  };

  return (
    <View style={styles.gap}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitle}>{header}</View>
        {!showEditor ? (
          <Pressable onPress={() => setEditing(true)} hitSlop={10}>
            <NotePencil size={24} color={colors.text} />
          </Pressable>
        ) : null}
      </View>
      {showEditor || pages.length > 1 ? (
        <PageTabs
          noun="page"
          labels={pages.map((p, i) => pageLabel(p.text, i, 'Page'))}
          current={index}
          onSelect={(i) => update({ page: i })}
          onAdd={() => {
            update({ pages: [...pages, { id: `p_${Date.now()}`, text: '' }], page: pages.length, text: undefined });
            setEditing(true);
          }}
          onRemove={(i) => {
            // The only page: empty it (a card always has one).
            if (pages.length < 2) return update({ pages: [{ ...pages[0], text: '' }], page: 0, text: undefined });
            const next = pages.filter((_, at) => at !== i);
            update({ pages: next, page: Math.min(index > i ? index - 1 : index, next.length - 1), text: undefined });
          }}
        />
      ) : null}
      {showEditor ? (
        // One editor per page: switching pages saves the one you left.
        <NoteEditor
          key={page.id}
          saved={page.text}
          fullscreen={fullscreen}
          autoFocus={editing}
          onSave={(text) => savePage(page.id, text)}
          onBlur={() => setEditing(false)}
        />
      ) : page.text ? (
        <NotePreview text={page.text} />
      ) : null}
    </View>
  );
}

function NotePreview({ text }: { text: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Text style={[styles.preview, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={3}>
      {text}
    </Text>
  );
}

function NoteEditor({
  saved,
  fullscreen,
  autoFocus,
  onSave,
  onBlur,
}: {
  saved: string;
  fullscreen: boolean;
  autoFocus: boolean;
  onSave: (text: string) => void;
  onBlur: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(saved);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(text);
  const saveRef = useRef(onSave);
  useEffect(() => {
    saveRef.current = onSave;
  });

  // Pick up edits made elsewhere (the same card open full screen) when not mid-typing.
  useEffect(() => {
    if (!pending.current) setText(saved);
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

  const onChange = (next: string) => {
    setText(next);
    latest.current = next;
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => {
      pending.current = null;
      saveRef.current(latest.current);
    }, SAVE_DELAY_MS);
  };

  return (
    <TextInput
      value={text}
      onChangeText={onChange}
      onBlur={onBlur}
      autoFocus={autoFocus}
      multiline
      placeholder="Write something…"
      placeholderTextColor={colors.textFaint}
      textAlignVertical="top"
      style={[styles.input, fullscreen && styles.inputFull, { color: colors.text, fontFamily: fonts.regular }]}
    />
  );
}

function NotesSettings({ card, update }: WidgetSettingsProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [confirm, setConfirm] = useState(false);
  const data = card.data as NotesData;
  const pages = notePages(data);
  const index = currentIndex(data, pages);
  const empty = !pages[index].text;
  return (
    <SettingRow label={pages.length > 1 ? 'Clear this page' : 'Clear note'}>
      <SmallButton
        disabled={empty}
        onPress={() => {
          if (!confirm) return setConfirm(true);
          update({ pages: pages.map((p, i) => (i === index ? { ...p, text: '' } : p)), text: undefined });
          setConfirm(false);
        }}
      >
        <Text style={[styles.buttonLabel, { color: confirm ? colors.danger : colors.text, fontFamily: fonts.medium }]}>
          {confirm ? 'Tap to confirm' : 'Clear'}
        </Text>
      </SmallButton>
    </SettingRow>
  );
}

export const notesWidget: WidgetDefinition = {
  type: 'notes',
  name: 'Notes',
  Icon: NotePencil,
  title: () => 'Notes',
  Body: NotesBody,
  Settings: NotesSettings,
  summary: (card: RootCard) => {
    const data = card.data as NotesData;
    const pages = notePages(data);
    const text = pages[currentIndex(data, pages)].text.split('\n')[0] || 'Empty note';
    return pages.length > 1 ? `${text} · ${pages.length} pages` : text;
  },
};

const styles = StyleSheet.create({
  gap: {
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTitle: {
    flexShrink: 1,
  },
  input: {
    minHeight: 110,
    fontSize: 16,
    lineHeight: 23,
    padding: 0,
  },
  inputFull: {
    minHeight: 420,
    fontSize: 18,
    lineHeight: 26,
  },
  preview: {
    fontSize: 15,
    lineHeight: 21,
  },
  buttonLabel: {
    fontSize: 13,
  },
});
