import { NotePencil } from 'phosphor-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';

interface NotesData {
  text?: string;
}

const SAVE_DELAY_MS = 500;

/** A single free-form note. Collapsed shows its first lines; expanded (or full screen) edits it. */
function NotesBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const saved = (card.data as NotesData).text ?? '';
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(saved);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(text);
  const updateRef = useRef(update);
  updateRef.current = update;

  // Pick up edits made elsewhere (the same card open full screen) when not mid-typing.
  useEffect(() => {
    if (!pending.current) setText(saved);
  }, [saved]);

  // Flush unsaved typing when the editor goes away.
  useEffect(
    () => () => {
      if (pending.current) {
        clearTimeout(pending.current);
        updateRef.current({ text: latest.current });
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
      updateRef.current({ text: latest.current });
    }, SAVE_DELAY_MS);
  };

  const [editing, setEditing] = useState(false);
  const showEditor = expanded || editing;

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
      {showEditor ? (
        <TextInput
          value={text}
          onChangeText={onChange}
          onBlur={() => setEditing(false)}
          autoFocus={editing}
          multiline
          placeholder="Write something…"
          placeholderTextColor={colors.textFaint}
          textAlignVertical="top"
          style={[styles.input, fullscreen && styles.inputFull, { color: colors.text, fontFamily: fonts.regular }]}
        />
      ) : text ? (
        <Text style={[styles.preview, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={3}>
          {text}
        </Text>
      ) : null}
    </View>
  );
}

function NotesSettings({ card, update }: WidgetSettingsProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [confirm, setConfirm] = useState(false);
  const empty = !(card.data as NotesData).text;
  return (
    <SettingRow label="Clear note">
      <SmallButton
        disabled={empty}
        onPress={() => {
          if (!confirm) return setConfirm(true);
          update({ text: '' });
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
  summary: (card: RootCard) => ((card.data as NotesData).text ?? '').split('\n')[0] || 'Empty note',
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
