import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { Check, ImagePlus, Layers, Smartphone } from 'lucide-react-native';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import {
  PRESET_BACKGROUNDS,
  presetPageUrl,
  presetPreviewUrl,
  UNSPLASH_URL,
  type BackgroundTone,
  type PresetBackground,
} from '@/consts/backgrounds';
import { useBackgroundStore, type BackgroundSource } from '@/data/backgroundStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Radio, Sheet } from '@/ui/Sheet';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

const CARD_GAP = 12;
const SIDE = 20;

/**
 * Canopy's background (Light & Dark themes): the see-through system wallpaper,
 * the system wallpaper drawn by Canopy, your own photo, or a built-in one from
 * the Dark / Light carousels. Only what Canopy draws itself can be blurred.
 */
export function BackgroundSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const source = useBackgroundStore((state) => state.source);
  const presetId = useBackgroundStore((state) => state.presetId);
  const { setSource, switchToSystemWallpaper, pickPhoto } = useBackgroundStore.getState();
  const colors = useColors();
  const fonts = useFontFamily();

  const options: { value: BackgroundSource | 'pick'; label: string; description: string; Icon: typeof Layers }[] = [
    { value: 'none', label: 'See-through', description: 'The system wallpaper behind Canopy · can’t be blurred', Icon: Layers },
    { value: 'system', label: 'System wallpaper', description: 'Your wallpaper, drawn by Canopy so it can blur · needs All-files access', Icon: Smartphone },
    { value: 'pick', label: 'Your photo', description: 'Pick any picture from your gallery', Icon: ImagePlus },
  ];

  const isSelected = (value: BackgroundSource | 'pick') =>
    value === 'pick' ? source === 'photo' && presetId === null : value === source;

  return (
    <Sheet visible={visible} onClose={onClose} title="Background">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.options}>
          {options.map(({ value, label, description, Icon }) => (
            <PressableSurface
              key={value}
              material="inset"
              radius={18}
              style={styles.option}
              onPress={() => {
                haptics.select();
                if (value === 'none') setSource('none');
                else if (value === 'system') void switchToSystemWallpaper();
                else void pickPhoto();
              }}
            >
              <Icon size={20} color={colors.textMuted} />
              <View style={styles.optionText}>
                <Text style={[styles.optionLabel, { color: colors.text, fontFamily: fonts.medium }]}>{label}</Text>
                <Text style={[styles.optionSub, { color: colors.textFaint, fontFamily: fonts.regular }]}>{description}</Text>
              </View>
              <Radio selected={isSelected(value)} />
            </PressableSurface>
          ))}
        </View>

        <Carousel tone="dark" title="Dark" />
        <Carousel tone="light" title="Light" />

        <Text style={[styles.credit, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Built-in backgrounds are from{' '}
          <Text style={{ fontFamily: fonts.bold }} onPress={() => void Linking.openURL(UNSPLASH_URL)}>
            Unsplash
          </Text>
          , used under the Unsplash License.
        </Text>
      </ScrollView>
    </Sheet>
  );
}

function Carousel({ tone, title }: { tone: BackgroundTone; title: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(360, width * 0.8);
  const presets = PRESET_BACKGROUNDS.filter((preset) => preset.tone === tone);

  return (
    <View style={styles.carousel}>
      <Text style={[styles.section, { color: colors.textMuted, fontFamily: fonts.semibold }]}>{title}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardWidth + CARD_GAP}
        decelerationRate="fast"
        contentContainerStyle={styles.carouselContent}
      >
        {presets.map((preset) => (
          <PresetCard key={preset.id} preset={preset} width={cardWidth} />
        ))}
      </ScrollView>
    </View>
  );
}

/** One built-in background: phone-shaped preview on the left; title, credit and link on the right. */
function PresetCard({ preset, width }: { preset: PresetBackground; width: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const selected = useBackgroundStore((state) => state.source === 'photo' && state.presetId === preset.id);
  const downloading = useBackgroundStore((state) => state.downloadingId === preset.id);

  return (
    <PressableSurface
      material="inset"
      radius={24}
      style={[styles.card, { width, borderColor: selected ? colors.accent : 'transparent' }]}
      onPress={() => {
        haptics.select();
        void useBackgroundStore.getState().choosePreset(preset);
      }}
    >
      <View style={[styles.preview, { backgroundColor: colors.surface }]}>
        <Image
          source={{ uri: presetPreviewUrl(preset) }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
        />
        {downloading ? (
          <View style={styles.previewBadge}>
            <ActivityIndicator color="#FFFFFF" />
          </View>
        ) : selected ? (
          <View style={[styles.check, { backgroundColor: colors.accent }]}>
            <Check size={14} color={colors.accentInk} strokeWidth={3} />
          </View>
        ) : null}
      </View>

      <View style={styles.info}>
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={3}>
          {preset.title}
        </Text>
        <Text style={[styles.byline, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          By <Text style={{ color: colors.text, fontFamily: fonts.bold }}>{preset.photographer}</Text> on{' '}
          <Text style={{ color: colors.text, fontFamily: fonts.bold }}>Unsplash</Text>
        </Text>
        <Text
          style={[styles.link, { color: colors.textFaint, fontFamily: fonts.regular }]}
          numberOfLines={1}
          onPress={() => void Linking.openURL(presetPageUrl(preset))}
          suppressHighlighting
        >
          {`unsplash.com/photos/${preset.id}`}
        </Text>
      </View>
    </PressableSurface>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  body: {
    paddingBottom: 8,
    gap: 18,
  },
  options: {
    paddingHorizontal: SIDE - 4,
    gap: 8,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  optionText: {
    flex: 1,
    gap: 2,
  },
  optionLabel: {
    fontSize: 15,
  },
  optionSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  carousel: {
    gap: 10,
  },
  section: {
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: SIDE,
  },
  carouselContent: {
    paddingHorizontal: SIDE - 4,
    gap: CARD_GAP,
  },
  card: {
    flexDirection: 'row',
    gap: 16,
    padding: 12,
    borderWidth: 2,
  },
  preview: {
    width: 96,
    aspectRatio: 9 / 18,
    borderRadius: 18,
    overflow: 'hidden',
  },
  previewBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  check: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    flex: 1,
    paddingTop: 8,
    gap: 10,
  },
  title: {
    fontSize: 17,
    lineHeight: 21,
  },
  byline: {
    fontSize: 13,
  },
  link: {
    fontSize: 11,
    fontStyle: 'italic',
    textDecorationLine: 'underline',
  },
  credit: {
    fontSize: 11,
    textAlign: 'center',
    paddingHorizontal: SIDE,
  },
});
