import { Download, RefreshCw, Trash2, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import type { PackStatus } from '@/native/dictionary';
import { Chip, ChipRow, SmallButton } from '@/root/settingsParts';
import { cancel, checkUpdate, formatBytes, install, labelOf, LANGUAGES, refreshPacks, remove, sizeOf, usePackStore, type Install } from '@/root/widgets/dictionary/packs';
import { Surface } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

/** A thin bar filled to `fraction` (0-1); with none known, a quarter-length bar that says "working". */
export function ProgressBar({ fraction }: { fraction: number | null }) {
  const colors = useColors();
  return (
    <View style={[styles.track, { backgroundColor: colors.border }]}>
      <View style={[styles.fill, { backgroundColor: colors.accent, width: `${Math.round((fraction ?? 0.25) * 100)}%` }]} />
    </View>
  );
}

function progressText(language: string, p: Install): { fraction: number | null; text: string } {
  const known = p.total > 0;
  const fraction = known ? Math.min(1, p.done / p.total) : null;
  const percent = fraction === null ? '' : `${GAP}${Math.round(fraction * 100)}%`;
  if (p.phase === 'starting') return { fraction: null, text: `Starting ${labelOf(language)}…` };
  if (p.phase === 'download') return { fraction, text: `Downloading${known ? ` ${formatBytes(p.done)} of ${formatBytes(p.total)}` : ` ${formatBytes(p.done)}`}${percent}` };
  return { fraction, text: `Building the dictionary${percent} - this takes a moment` };
}

/** Asks for a language's size, then confirms the download (it can be hundreds of MB). */
async function startDownload(name: string, update = false) {
  haptics.step();
  let size = '';
  try {
    const info = await sizeOf(name);
    if (info.bytes > 0) size = formatBytes(info.bytes);
  } catch (e) {
    toast(e instanceof Error && /404/.test(e.message) ? `kaikki.org has no dictionary called “${name}”` : 'Couldn’t reach kaikki.org', true);
    return;
  }
  Alert.alert(
    update ? `Update ${labelOf(name)}?` : `Download ${labelOf(name)}?`,
    `${size ? `It’s ${size} to download, then boiled down to a smaller file on your phone. ` : ''}Best on Wi-Fi. The dictionary then works completely offline.`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: update ? 'Update' : 'Download', onPress: () => void install(name) },
    ],
  );
}

function confirmDelete(pack: PackStatus) {
  Alert.alert(`Delete ${labelOf(pack.language)}?`, `Frees ${formatBytes(pack.bytes)}. You can download it again any time.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => void remove(pack.language) },
  ]);
}

/**
 * The card's dictionaries: each downloaded language with its size, update and delete; downloads in progress with their
 * progress bars (and cancel); and the languages that can be added. Everything is offline once downloaded.
 */
export function PackManager() {
  const colors = useColors();
  const fonts = useFontFamily();
  const packs = usePackStore((s) => s.packs);
  const installing = usePackStore((s) => s.installing);
  const errors = usePackStore((s) => s.errors);
  const updates = usePackStore((s) => s.updates);
  const [other, setOther] = useState('');
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    void refreshPacks();
  }, []);

  const have = new Set(packs.map((p) => p.language));
  const working = Object.keys(installing);
  const addable = LANGUAGES.filter((l) => !have.has(l.name) && !installing[l.name]);

  return (
    <View style={styles.wrap}>
      {packs.map((pack) => {
        const active = installing[pack.language];
        return (
          <Surface key={pack.language} material="inset" radius={16} style={styles.row}>
            <View style={styles.rowTop}>
              <View style={styles.rowText}>
                <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]}>{labelOf(pack.language)}</Text>
                <Text style={[styles.meta, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={2}>
                  {`${pack.words.toLocaleString()} words${GAP}${formatBytes(pack.bytes)}${GAP}offline${updates[pack.language] ? ', update available' : ''}`}
                </Text>
              </View>
              {active ? null : (
                <>
                  <SmallButton selected={updates[pack.language]} onPress={() => void startDownload(pack.language, true)}>
                    <RefreshCw size={15} color={updates[pack.language] ? colors.accentInk : colors.text} />
                  </SmallButton>
                  <SmallButton onPress={() => confirmDelete(pack)}>
                    <Trash2 size={15} color={colors.danger} />
                  </SmallButton>
                </>
              )}
            </View>
            {active ? <Progress language={pack.language} install={active} /> : null}
          </Surface>
        );
      })}

      {working
        .filter((name) => !have.has(name))
        .map((name) => (
          <Surface key={name} material="inset" radius={16} style={styles.row}>
            <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]}>{labelOf(name)}</Text>
            <Progress language={name} install={installing[name]} />
          </Surface>
        ))}

      {Object.entries(errors)
        .filter(([, message]) => !!message)
        .map(([name, message]) => (
          <Text key={name} style={[styles.error, { color: colors.danger, fontFamily: fonts.regular }]}>{`${labelOf(name)}: ${message}`}</Text>
        ))}

      {packs.length > 0 ? (
        <View style={styles.actions}>
          <SmallButton
            disabled={checking}
            onPress={async () => {
              setChecking(true);
              const results = await Promise.all(packs.map((p) => checkUpdate(p)));
              setChecking(false);
              toast(
                results.some(Boolean)
                  ? 'There’s an update - tap the refresh button on the language'
                  : results.includes(null)
                    ? 'Couldn’t reach kaikki.org'
                    : 'Your dictionaries are up to date',
                true,
              );
            }}
          >
            <View style={styles.inline}>
              {checking ? <ActivityIndicator size="small" color={colors.text} /> : <RefreshCw size={14} color={colors.text} />}
              <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.medium }]}>Check for updates</Text>
            </View>
          </SmallButton>
        </View>
      ) : null}

      <ChipRow label="Add a language">
        {addable.map((l) => (
          <Chip key={l.name} label={l.label} icon={Download} onPress={() => void startDownload(l.name)} />
        ))}
      </ChipRow>
      <Surface material="inset" radius={22} style={styles.otherBox}>
        <TextInput
          value={other}
          onChangeText={setOther}
          onSubmitEditing={() => {
            const name = other.trim();
            if (!name) return;
            setOther('');
            void startDownload(name.charAt(0).toUpperCase() + name.slice(1));
          }}
          returnKeyType="go"
          autoCapitalize="words"
          autoCorrect={false}
          placeholder="Another language - type its English name, then Go"
          placeholderTextColor={colors.textFaint}
          style={[styles.otherInput, { color: colors.text, fontFamily: fonts.regular }]}
        />
      </Surface>
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Dictionaries come from Wiktionary, extracted by kaikki.org (CC BY-SA). Each language is a one-off download, and works offline after that.
      </Text>
    </View>
  );
}

function Progress({ language, install: p }: { language: string; install: Install }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { fraction, text } = progressText(language, p);
  return (
    <View style={styles.progress}>
      <ProgressBar fraction={fraction} />
      <View style={styles.progressLine}>
        <Text style={[styles.meta, styles.progressText, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {text}
        </Text>
        <SmallButton onPress={() => cancel(language)}>
          <X size={14} color={colors.text} />
        </SmallButton>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  row: { padding: 12, gap: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowText: { flex: 1, gap: 2 },
  name: { fontSize: 15 },
  meta: { fontSize: 12, lineHeight: 17 },
  error: { fontSize: 12, lineHeight: 17 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  progress: { gap: 6 },
  progressLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progressText: { flex: 1 },
  actions: { flexDirection: 'row', gap: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  buttonText: { fontSize: 13 },
  otherBox: { height: 44, paddingHorizontal: 16, justifyContent: 'center' },
  otherInput: { fontSize: 14, paddingVertical: 0 },
  hint: { fontSize: 11, lineHeight: 16 },
});
