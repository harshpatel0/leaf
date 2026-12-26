import { NotePencil } from 'phosphor-react-native';
import { FileDown, FileText, Share2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useUiStore } from '@/data/uiStore';
import { PageTabs, pageLabel, type MenuAction } from '@/root/PageTabs';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { chooseExportFolder, exportFolderLabel, exportNote, shareNote, useExportFolderStore } from '@/root/widgets/notes/exportNote';
import { markdownNodes, type MarkdownTheme } from '@/root/widgets/notes/MarkdownText';
import { titleOf } from '@/root/widgets/notes/markdown';
import { NoteEditor } from '@/root/widgets/notes/NoteEditor';
import { sharePdf } from '@/root/widgets/notes/pdf';
import { pdfFontLabel } from '@/root/widgets/notes/pdfFont';
import { uniqueIds } from '@/root/widgets/uniqueIds';
import { toast } from '@/ui/toast';
import { GAP } from '@/utils/gap';

interface NotePage {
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

/** In LeafDesk, where a note is saved on the computer: it asks where each time, and there's nothing to share with. */
const ON_COMPUTER = Platform.OS === 'web';

/** The card's pages - an old single note reads as page 1. */
export function notePages(data: NotesData): NotePage[] {
  return data.pages && data.pages.length > 0 ? uniqueIds(data.pages) : [{ id: 'p0', text: data.text ?? '' }];
}

function currentIndex(data: NotesData, pages: NotePage[]): number {
  return Math.min(Math.max(0, data.page ?? 0), pages.length - 1);
}

/** A new page holding `text`, shown - for the "note …" command. */
export function withNewPage(data: NotesData, text: string): Partial<NotesData> {
  const pages = notePages(data);
  // An empty first page (a brand-new card) just takes the text.
  if (pages.length === 1 && !pages[0].text.trim()) return { pages: [{ ...pages[0], text }], page: 0, text: undefined };
  return { pages: [...pages, { id: `p_${Date.now()}`, text }], page: pages.length, text: undefined };
}

/** Notes, in pages. Collapsed shows the whole page as rendered Markdown; expanded (or full screen) edits it. */
function NotesBody({ card, expanded, fullscreen, narrow, header, update }: WidgetBodyProps) {
  const data = card.data as NotesData;
  const pages = notePages(data);
  const index = currentIndex(data, pages);
  const page = pages[index];
  const showEditor = expanded || fullscreen;
  const colors = useColors();
  const family = useUiStore((state) => state.fontFamily);

  // What holding a page's tab offers besides rename / spin off / delete: getting the note out.
  const exportActions = (i: number): MenuAction[] => {
    const text = pages[i].text;
    const empty = !text.trim();
    const title = titleOf(text, 'Note');
    const pdf = async (font: 'app' | 'roboto') => {
      const result = await sharePdf(text, { accent: colors.accent, accentInk: colors.accentInk }, font, family);
      // No reason: you backed out of saving it.
      if (!result.ok) return void (result.reason && toast(`Couldn’t make the PDF: ${result.reason}`, true));
      if (result.where) toast(`Saved to ${result.where}`, true);
    };
    return [
      {
        label: 'Export as Markdown',
        icon: <FileDown size={18} color={empty ? colors.textFaint : colors.text} />,
        disabled: empty,
        onPress: async () => {
          const result = await exportNote(title, text);
          if (result.ok) toast(`Saved to ${result.where}`, true);
          else if (result.reason) toast(`Couldn’t export: ${result.reason}`, true);
        },
      },
      ...(ON_COMPUTER
        ? []
        : [{
            label: 'Share Markdown',
            icon: <Share2 size={18} color={empty ? colors.textFaint : colors.text} />,
            disabled: empty,
            onPress: () => void shareNote(title, text),
          }]),
      {
        label: ON_COMPUTER ? 'Export as PDF' : 'Share as PDF',
        icon: <FileText size={18} color={empty ? colors.textFaint : colors.text} />,
        disabled: empty,
        choices: [
          { label: pdfFontLabel('app', family), onPress: () => void pdf('app') },
          { label: pdfFontLabel('roboto', family), onPress: () => void pdf('roboto') },
        ],
      },
    ];
  };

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
      </View>
      {showEditor || pages.length > 1 ? (
        <PageTabs
          noun="page"
          labels={pages.map((p, i) => pageLabel(p.text, i, 'Page'))}
          current={index}
          onSelect={(i) => update({ page: i })}
          onAdd={() => update({ pages: [...pages, { id: `p_${Date.now()}`, text: '' }], page: pages.length, text: undefined })}
          actions={exportActions}
          onRename={(i, name) => {
            // A page is called by its first line: renaming changes that line (keeping a "# " heading mark).
            const lines = pages[i].text.split('\n');
            // (The first line with something on it: that's the one the tab shows.)
            const titleLine = Math.max(0, lines.findIndex((l) => l.trim()));
            lines[titleLine] = `${/^#{1,6}\s+/.exec(lines[titleLine])?.[0] ?? ''}${name}`;
            update({ pages: pages.map((p, at) => (at === i ? { ...p, text: lines.join('\n') } : p)), text: undefined });
          }}
          targets={() =>
            useRootStore
              .getState()
              .cards.filter((c) => c.type === 'notes' && c.id !== card.id)
              .map((c) => ({ id: c.id, label: String((c.data as { name?: string }).name ?? '').trim() || 'Notes' }))
          }
          onSpinOff={(i, target) => {
            const moved = pages[i];
            const rest = pages.filter((_, at) => at !== i);
            update({ pages: rest, page: Math.min(index > i ? index - 1 : index, rest.length - 1), text: undefined });
            const store = useRootStore.getState();
            const other = target ? store.cards.find((c) => c.id === target) : null;
            if (!other) {
              store.addCard('notes', { pages: [moved], page: 0 });
              return;
            }
            const there = notePages(other.data as NotesData);
            const blank = there.length === 1 && !there[0].text.trim();
            store.updateCardData(other.id, { pages: blank ? [moved] : [...there, moved], page: blank ? 0 : there.length, text: undefined });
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
          onSave={(text) => savePage(page.id, text)}
        />
      ) : page.text ? (
        <NotePreview text={page.text} narrow={narrow} />
      ) : null}
    </View>
  );
}

function NotePreview({ text, narrow }: { text: string; narrow?: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const theme: MarkdownTheme = useMemo(
    () => ({ text: colors.text, muted: colors.textMuted, faint: colors.textFaint, accent: colors.accent, regular: fonts.regular, bold: fonts.bold, size: narrow ? 13 : 15 }),
    [narrow, colors.text, colors.textMuted, colors.textFaint, colors.accent, fonts.regular, fonts.bold],
  );
  return (
    <Text style={[styles.preview, narrow && styles.previewNarrow, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={narrow ? 9 : undefined}>
      {markdownNodes(text, theme, false)}
    </Text>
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
  const folderName = useExportFolderStore((state) => state.folderName);
  const folderUri = useExportFolderStore((state) => state.folderUri);
  return (
    <>
    <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
      {ON_COMPUTER ? 'Right-click a page’s tab to save it as Markdown or a PDF on this computer.' : 'Hold a page’s tab to export it as Markdown or share it as a PDF.'}
    </Text>
    {ON_COMPUTER ? null : (
      <SettingRow label={`Export folder: ${exportFolderLabel(folderName)}`}>
        <SmallButton onPress={() => void chooseExportFolder()}>
          <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Choose</Text>
        </SmallButton>
        {folderUri ? (
          <SmallButton onPress={() => useExportFolderStore.getState().setFolder(null, null)}>
            <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Reset</Text>
          </SmallButton>
        ) : null}
      </SettingRow>
    )}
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
    </>
  );
}

export const notesWidget: WidgetDefinition = {
  type: 'notes',
  half: true,
  name: 'Notes',
  Icon: NotePencil,
  title: () => 'Notes',
  Body: NotesBody,
  Settings: NotesSettings,
  summary: (card: RootCard) => {
    const data = card.data as NotesData;
    const pages = notePages(data);
    const text = titleOf(pages[currentIndex(data, pages)].text, 'Empty note');
    return pages.length > 1 ? `${text}${GAP}${pages.length} pages` : text;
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
  previewNarrow: {
    fontSize: 13,
    lineHeight: 18,
  },
  buttonLabel: {
    fontSize: 13,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
  },
});
