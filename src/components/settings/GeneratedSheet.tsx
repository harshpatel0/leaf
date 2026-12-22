import { Check, Shuffle } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import type Svg from 'react-native-svg';

import { useBackgroundStore } from '@/data/backgroundStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';
import { GENERATORS, generateWallpaper, H, randomSeed, W, type GeneratorId, type Tone } from '@/wallpaper/generate';
import { WallpaperArt } from '@/wallpaper/WallpaperArt';
import { createStyles } from '@/ui/styles';

const SIDE = 20;

/** The generator, tone and seed behind the current background, if it is a generated one ("gen:style:tone:seed"). */
function currentSpec(): { generator: GeneratorId; tone: Tone; seed: string } | null {
  const id = useBackgroundStore.getState().presetId;
  if (!id?.startsWith('gen:')) return null;
  const [, generator, tone, ...seed] = id.split(':');
  if (!GENERATORS.some((g) => g.id === generator) || (tone !== 'dark' && tone !== 'light')) return null;
  return { generator: generator as GeneratorId, tone, seed: seed.join(':') };
}

/**
 * Settings → Background → Generated: pick a style, type a seed (or shuffle one), preview it live, and use it. The same seed
 * and style always draw the same picture. Nothing is downloaded - it's drawn here and saved like a photo you picked.
 */
export function GeneratedSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Generated">
      <Maker onDone={onClose} />
    </Sheet>
  );
}

function Maker({ onDone }: { onDone: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { width } = useWindowDimensions();
  const [start] = useState(currentSpec);
  const [generator, setGenerator] = useState<GeneratorId>(start?.generator ?? 'topo');
  const [tone, setTone] = useState<Tone>(start?.tone ?? 'dark');
  const [seed, setSeed] = useState(() => start?.seed ?? randomSeed());
  const [exporting, setExporting] = useState(false);
  const exportRef = useRef<Svg>(null);

  const art = useMemo(() => generateWallpaper(generator, seed, tone), [generator, seed, tone]);
  const previewW = Math.min(190, width * 0.5);

  // Saving draws it once at full size (one dp = one pixel row of the PNG, so it comes out at the phone's own resolution).
  useEffect(() => {
    if (!exporting) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        exportRef.current?.toDataURL((base64: string) => {
          const png = base64.replace(/^data:image\/png;base64,/, '');
          const ok = useBackgroundStore.getState().chooseGenerated(png, `${generator}:${tone}:${seed}`);
          setExporting(false);
          if (ok) {
            haptics.success();
            onDone();
          } else {
            haptics.error();
          }
        });
      });
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exporting]);

  const chip = (label: string, selected: boolean, onPress: () => void) => (
    <PressableSurface
      key={label}
      material="inset"
      radius={14}
      style={[styles.chip, { borderColor: selected ? colors.accent : 'transparent' }]}
      onPress={() => {
        haptics.step();
        onPress();
      }}
    >
      <Text style={[styles.chipText, { color: selected ? colors.text : colors.textMuted, fontFamily: selected ? fonts.bold : fonts.medium }]}>{label}</Text>
    </PressableSurface>
  );

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={[styles.preview, { width: previewW, height: previewW * (H / W), backgroundColor: colors.surface }]}>
        <WallpaperArt art={art} />
      </View>

      <View style={styles.block}>
        <Text style={[styles.section, { color: colors.textMuted, fontFamily: fonts.semibold }]}>Style</Text>
        <View style={styles.chips}>{GENERATORS.map((g) => chip(g.label, g.id === generator, () => setGenerator(g.id)))}</View>
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>{GENERATORS.find((g) => g.id === generator)?.hint}</Text>
      </View>

      <View style={styles.block}>
        <Text style={[styles.section, { color: colors.textMuted, fontFamily: fonts.semibold }]}>Tone</Text>
        <View style={styles.chips}>
          {chip('Dark', tone === 'dark', () => setTone('dark'))}
          {chip('Light', tone === 'light', () => setTone('light'))}
        </View>
      </View>

      <View style={styles.block}>
        <Text style={[styles.section, { color: colors.textMuted, fontFamily: fonts.semibold }]}>Seed</Text>
        <View style={styles.seedRow}>
          <Surface material="inset" radius={16} style={styles.seedBox}>
            <TextInput
              value={seed}
              onChangeText={setSeed}
              placeholder="Type anything"
              placeholderTextColor={colors.textFaint}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.input, { color: colors.text, fontFamily: fonts.medium }]}
            />
          </Surface>
          <PressableSurface
            material="inset"
            radius={16}
            style={styles.shuffle}
            onPress={() => {
              haptics.step();
              setSeed(randomSeed());
            }}
          >
            <Shuffle size={20} color={colors.text} />
          </PressableSurface>
        </View>
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          The same seed and style always make the same picture, so you can type a favourite back in.
        </Text>
      </View>

      <Pressable
        disabled={exporting}
        style={[styles.use, { backgroundColor: colors.accent, opacity: exporting ? 0.7 : 1 }]}
        onPress={() => {
          if (!seed.trim()) return toast('Type a seed or tap shuffle');
          haptics.step();
          setExporting(true);
        }}
      >
        {exporting ? <ActivityIndicator color={colors.accentInk} /> : <Check size={18} color={colors.accentInk} strokeWidth={3} />}
        <Text style={[styles.useText, { color: colors.accentInk, fontFamily: fonts.bold }]}>Use this wallpaper</Text>
      </Pressable>

      {exporting ? (
        <View pointerEvents="none" style={styles.offscreen}>
          <WallpaperArt ref={exportRef} art={art} width={W} height={H} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = createStyles({
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: SIDE, paddingBottom: 12, gap: 18, alignItems: 'stretch' },
  preview: { alignSelf: 'center', borderRadius: 22, overflow: 'hidden' },
  block: { gap: 8 },
  section: { fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderWidth: 2 },
  chipText: { fontSize: 14 },
  hint: { fontSize: 12, lineHeight: 16 },
  seedRow: { flexDirection: 'row', gap: 8 },
  seedBox: { flex: 1, height: 48, paddingHorizontal: 14, justifyContent: 'center' },
  input: { fontSize: 15, padding: 0 },
  shuffle: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  use: { height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  useText: { fontSize: 15 },
  // Drawn at the phone's own size while it's being saved, out of sight.
  offscreen: { position: 'absolute', left: -2000, top: 0, width: W, height: H },
});
