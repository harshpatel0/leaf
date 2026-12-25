import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';

import { askDescription } from '@/external/ask';
import type { Description } from '@/external/format';
import { tryKey } from '@/external/keys';
import { keyIdOf } from '@/external/address';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SmallButton } from '@/root/settingsParts';
import { Surface } from '@/ui/Surface';

/** Somewhere to put a server's access key. It's tried first: `onKey` only gets one the server takes, with what it then offers. */
export function KeyField({ url, onKey }: { url: string; onKey: (key: string, description: Description) => void | Promise<void> }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const use = async () => {
    const key = text.trim();
    if (busy || !key) return;
    if (!keyIdOf(key)) return setProblem('That isn’t a whole access key. They start with “leaf1_”.');
    setBusy(true);
    setProblem(null);
    tryKey(url, key);
    try {
      await onKey(key, await askDescription(url));
      setText('');
    } catch (e) {
      tryKey(url, null);
      setProblem(e instanceof Error ? e.message : 'Couldn’t reach the server.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.gap}>
      <View style={styles.row}>
        <Surface material="inset" radius={17} style={styles.field}>
          <TextInput
            value={text}
            onChangeText={(next) => {
              setText(next);
              setProblem(null);
            }}
            onSubmitEditing={() => void use()}
            editable={!busy}
            placeholder="Paste its access key"
            placeholderTextColor={colors.textFaint}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            importantForAutofill="no"
            returnKeyType="done"
            accessibilityLabel="Access key"
            style={[styles.input, { color: colors.text, fontFamily: fonts.medium }]}
          />
        </Surface>
        <SmallButton selected disabled={busy || !text.trim()} onPress={() => void use()}>
          {busy ? <ActivityIndicator size="small" color={colors.accentInk} /> : <Text style={[styles.button, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Use key</Text>}
        </SmallButton>
      </View>
      {problem ? <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{problem}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 6, alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  field: { flex: 1, height: 38, paddingHorizontal: 13, justifyContent: 'center' },
  input: { fontSize: 14, paddingVertical: 0 },
  button: { fontSize: 13 },
  note: { fontSize: 13, lineHeight: 18 },
});
