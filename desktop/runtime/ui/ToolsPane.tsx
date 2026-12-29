import { ArrowUp, ImagePlus, Pipette, RotateCcw } from 'lucide-react-native';
import { createElement, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ACCENT_PRESETS, SURFACE_STYLE_LABEL, THEME_LABEL, type SurfaceStyle, type ThemeId } from '@/consts/colors';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { ColorPicker } from '@/ui/ColorPicker';

import { Chip } from '../../ui/parts/Chip';
import { Field } from '../../ui/parts/Field';
import { IconButton } from '../../ui/parts/IconButton';
import { Plate, useInset } from '../../ui/parts/Plate';
import { Faint, Title } from '../../ui/parts/Words';

import type { Network } from './project';
import { ask, dress, reset, setNetwork, useRuntime, WALLS, type Entry } from './store';
import { Toggle } from './Toggle';
import { Coloured } from './xml';

/** Glass first: it's the one people are likely to use. */
const STYLES: SurfaceStyle[] = ['glass', 'classic', 'aurora', 'pastel'];
const THEMES: ThemeId[] = ['dark', 'light', 'focus', 'sun', 'accent'];
const NETWORKS: [Network, string][] = [['normal', 'Normal'], ['slow', 'Slow'], ['offline', 'Offline']];

/** How Leaf looks around your card, what it's up against, and what was said. */
export function ToolsPane() {
  return (
    <Plate style={styles.pane}>
      <ScrollView contentContainerStyle={styles.under}>
        <Looks />
        <Conditions />
        <Assistant />
        <Log />
      </ScrollView>
    </Plate>
  );
}

function Looks() {
  const { theme, style, wall, own, compact, slim } = useRuntime();
  const colors = useColors();
  const picker = useRef<HTMLInputElement>(null);
  const choose = (file: File | undefined) => {
    if (!file) return;
    const read = new FileReader();
    read.onload = () => dress({ own: String(read.result), wall: 'own' });
    read.readAsDataURL(file);
  };
  return (
    <>
      <Title>Style</Title>
      <View style={styles.row}>
        {STYLES.map((id) => <Chip key={id} label={SURFACE_STYLE_LABEL[id]} on={style === id} onPress={() => dress({ style: id })} />)}
      </View>
      <Title>Theme</Title>
      <View style={styles.row}>
        {THEMES.map((id) => <Chip key={id} label={THEME_LABEL[id]} on={theme === id} onPress={() => dress({ theme: id })} />)}
      </View>
      <Title>Accent</Title>
      <Accent />
      <Title>Background</Title>
      <View style={styles.row}>
        {[...WALLS, ...(own ? [{ id: 'own', label: 'Yours', url: own }] : [])].map((one) => (
          <Pressable
            key={one.id}
            accessibilityRole="button"
            accessibilityLabel={one.label}
            accessibilityState={{ selected: wall === one.id }}
            onPress={() => dress({ wall: one.id })}
            style={[styles.wall, { borderColor: wall === one.id ? colors.accent : 'transparent', backgroundColor: colors.backgroundSolid }]}
          >
            {one.url ? createElement('img', { src: one.url, alt: '', style: { width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 } }) : null}
          </Pressable>
        ))}
        <IconButton Icon={ImagePlus} label="A picture of your own" hinted onPress={() => picker.current?.click()} />
        {createElement('input', { ref: picker, type: 'file', accept: 'image/png,image/jpeg,image/webp', style: { display: 'none' }, onChange: (e: { target: HTMLInputElement }) => choose(e.target.files?.[0]) })}
      </View>
      {theme === 'focus' || theme === 'sun' || theme === 'accent' ? <Faint>This theme is a solid colour, so no background shows.</Faint> : null}
      <Title>Card size</Title>
      <Toggle label="Compact cards" on={compact} onChange={(on) => dress({ compact: on })} />
      <Toggle label="Slim pinned cards" on={slim} onChange={(on) => dress({ slim: on })} />
    </>
  );
}

/** Leaf's accent colours, and any other. */
function Accent() {
  const accent = useRuntime((state) => state.accent);
  const colors = useColors();
  const preset = ACCENT_PRESETS.some((one) => one.value.toLowerCase() === accent.toLowerCase());
  const [custom, setCustom] = useState(!preset);
  return (
    <>
      <View style={styles.row}>
        {ACCENT_PRESETS.map((one) => (
          <Pressable
            key={one.name}
            accessibilityRole="button"
            accessibilityLabel={one.name}
            accessibilityState={{ selected: accent.toLowerCase() === one.value.toLowerCase() }}
            onPress={() => dress({ accent: one.value })}
            style={[styles.swatch, { borderColor: accent.toLowerCase() === one.value.toLowerCase() ? colors.text : 'transparent' }]}
          >
            <View style={[styles.dot, { backgroundColor: one.value }]} />
          </Pressable>
        ))}
        <IconButton Icon={Pipette} label="Another colour" hinted onPress={() => setCustom((open) => !open)} />
      </View>
      {custom ? <ColorPicker value={accent} onChange={(value) => dress({ accent: value })} /> : null}
    </>
  );
}

function Conditions() {
  const network = useRuntime((state) => state.network);
  return (
    <>
      <Title>Connection</Title>
      <View style={styles.row}>
        {NETWORKS.map(([id, label]) => <Chip key={id} label={label} on={network === id} onPress={() => setNetwork(id)} />)}
      </View>
      <View style={styles.row}>
        <Chip Icon={RotateCcw} label="Start the card afresh" onPress={reset} />
      </View>
    </>
  );
}

function Assistant() {
  const phrases = useRuntime((state) => state.phrases);
  const [words, setWords] = useState('');
  const send = (said: string) => said.trim() && ask(said.trim());
  return (
    <>
      <Title>Leaf Assistant</Title>
      <View style={styles.ask}>
        <View style={styles.fill}>
          <Field value={words} onChange={setWords} onEnter={() => send(words)} placeholder="Ask something" label="Ask Leaf Assistant" />
        </View>
        <IconButton Icon={ArrowUp} label="Ask" onPress={() => send(words)} />
      </View>
      {phrases.length > 0 ? (
        <View style={styles.row}>
          {phrases.map((phrase) => <Chip key={phrase} label={phrase.replace(/\{\w+\}/g, '…')} onPress={() => (phrase.includes('{') ? setWords(phrase.replace(/\{\w+\}/g, '…')) : send(phrase))} />)}
        </View>
      ) : (
        <Faint>A card’s own phrases show here.</Faint>
      )}
    </>
  );
}

function Log() {
  const log = useRuntime((state) => state.log);
  return (
    <>
      <Title>What Leaf asked</Title>
      {log.length === 0 ? <Faint>Nothing yet.</Faint> : log.map((entry) => <Line key={entry.id} entry={entry} />)}
    </>
  );
}

function Line({ entry }: { entry: Entry }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const inset = useInset();
  const [open, setOpen] = useState(false);
  const worries = entry.notes.length + (entry.failed ? 1 : 0);
  return (
    <View style={[styles.line, { backgroundColor: inset }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={entry.what} aria-expanded={open} onPress={() => setOpen(!open)} style={styles.head}>
        <Text numberOfLines={1} style={[styles.fill, { color: colors.text, fontFamily: fonts.medium, fontSize: 13 }]}>{entry.what}</Text>
        <Text style={{ color: worries ? colors.danger : colors.textMuted, fontFamily: fonts.regular, fontSize: 12 }}>
          {entry.failed ? 'failed' : entry.notes.length ? `${entry.notes.length} to fix` : entry.ms === null ? '…' : `${Math.round(entry.ms)} ms`}
        </Text>
      </Pressable>
      {[...(entry.failed ? [entry.failed] : []), ...entry.notes].map((note, i) => <Text key={i} selectable style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{note}</Text>)}
      {entry.logged.map((said, i) => <Text key={i} selectable style={[styles.mono, { color: colors.textMuted }]}>{said}</Text>)}
      {open && entry.xml ? <Text selectable style={[styles.mono, { color: colors.text }]}><Coloured xml={entry.xml} /></Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, padding: 3 },
  dot: { flex: 1, borderRadius: 12 },
  pane: { width: 320 },
  under: { padding: 18, gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  wall: { width: 36, height: 56, borderRadius: 10, borderWidth: 2, overflow: 'hidden' },
  ask: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fill: { flex: 1, minWidth: 0 },
  line: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  note: { fontSize: 12, lineHeight: 16 },
  mono: { fontSize: 11, lineHeight: 15, fontFamily: 'ui-monospace, Consolas, monospace', whiteSpace: 'pre-wrap', wordBreak: 'break-all' } as object,
});
