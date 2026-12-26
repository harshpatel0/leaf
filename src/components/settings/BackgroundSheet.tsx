import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { Check, ChevronRight, ImagePlus, Layers, Lock, Smartphone, Sparkles } from 'lucide-react-native';
import { Fragment, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import {
  PRESET_BACKGROUNDS,
  presetPageUrl,
  presetPreview,
  UNSPLASH_URL,
  type BackgroundTone,
  type PresetBackground,
} from '@/consts/backgrounds';
import { GeneratedSheet } from '@/components/settings/GeneratedSheet';
import { UnsplashSheet } from '@/components/settings/UnsplashSheet';
import { useBackgroundStore, type BackgroundSource } from '@/data/backgroundStore';
import { withReferral } from '@/data/unsplash';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { setSystemWallpaper, type WallpaperScreen } from '@/native/apps';
import { Radio, Sheet } from '@/ui/Sheet';
import { PressableSurface } from '@/ui/Surface';
import { UnsplashLogo } from '@/ui/UnsplashLogo';
import { haptics } from '@/utils/haptics';

const CARD_GAP = 12;
const SIDE = 20;

/**
 * Canopy's background (Light & Dark themes): the see-through system wallpaper,
 * the system wallpaper drawn by Canopy, your own photo, one searched from
 * Unsplash, or a built-in one from the Dark / Light carousels. Only what Canopy draws itself can be blurred.
 */
export function BackgroundSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Background">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <BackgroundPicker />
      </ScrollView>
    </Sheet>
  );
}

/** The choices and both carousels - shared by the sheet and onboarding. Applies live. */
export function BackgroundPicker() {
  const source = useBackgroundStore((state) => state.source);
  const presetId = useBackgroundStore((state) => state.presetId);
  const photoUri = useBackgroundStore((state) => state.photoUri);
  const fromUnsplash = useBackgroundStore((state) => state.unsplash !== null);
  const [unsplashOpen, setUnsplashOpen] = useState(false);
  const [generatedOpen, setGeneratedOpen] = useState(false);
  const generated = useBackgroundStore((state) => state.presetId?.startsWith('gen:') ?? false);
  const { setSource, switchToSystemWallpaper, pickPhoto } = useBackgroundStore.getState();
  const colors = useColors();
  const fonts = useFontFamily();

  const options: { value: BackgroundSource | 'pick'; label: string; description: string; Icon: typeof Layers }[] = [
    { value: 'none', label: 'See-through', description: 'The system wallpaper behind Leaf. It can’t be blurred', Icon: Layers },
    { value: 'system', label: 'System wallpaper', description: 'Your wallpaper, drawn by Leaf so it can blur. Needs All-files access', Icon: Smartphone },
    { value: 'pick', label: 'Your photo', description: 'Pick any picture from your gallery', Icon: ImagePlus },
  ];

  const isSelected = (value: BackgroundSource | 'pick') =>
    value === 'pick' ? source === 'photo' && presetId === null && !fromUnsplash && !generated : value === source;
  const photoIsGenerated = source === 'photo' && generated;

  return (
    <View style={styles.body}>
        <View style={styles.options}>
          {options.map(({ value, label, description, Icon }) => (
            <Fragment key={value}>
              <PressableSurface
                material="inset"
                radius={18}
                style={styles.option}
                onPress={() => {
                  haptics.step();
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
              {/* Right where you picked it. Keyed by the picture, so the ticks don't carry over to the next one. */}
              {value === 'pick' && isSelected('pick') ? <SetAsWallpaper key={photoUri} /> : null}
            </Fragment>
          ))}
          <PressableSurface
            material="inset"
            radius={18}
            style={styles.option}
            onPress={() => {
              haptics.step();
              setGeneratedOpen(true);
            }}
          >
            <Sparkles size={20} color={colors.textMuted} />
            <View style={styles.optionText}>
              <Text style={[styles.optionLabel, { color: colors.text, fontFamily: fonts.medium }]}>Generated</Text>
              <Text style={[styles.optionSub, { color: colors.textFaint, fontFamily: fonts.regular }]}>
                Made from a seed you type: aurora, waves, facets or a topographic map
              </Text>
            </View>
            {photoIsGenerated ? <Radio selected /> : <ChevronRight size={18} color={colors.textFaint} />}
          </PressableSurface>
          <PressableSurface
            material="inset"
            radius={18}
            style={styles.option}
            onPress={() => {
              haptics.step();
              setUnsplashOpen(true);
            }}
          >
            <UnsplashLogo size={18} color={colors.textMuted} />
            <View style={styles.optionText}>
              <Text style={[styles.optionLabel, { color: colors.text, fontFamily: fonts.medium }]}>Unsplash</Text>
              <Text style={[styles.optionSub, { color: colors.textFaint, fontFamily: fonts.regular }]}>
                Search millions of free photos. Use one here or as your phone’s wallpaper
              </Text>
            </View>
            {source === 'photo' && fromUnsplash ? <Radio selected /> : <ChevronRight size={18} color={colors.textFaint} />}
          </PressableSurface>
        </View>

        {source === 'photo' && fromUnsplash ? <UnsplashCredit /> : null}
        {source === 'photo' && !isSelected('pick') ? <SetAsWallpaper key={photoUri} /> : null}

        <Carousel tone="mine" title="My Collection" />
        <Carousel tone="color" title="Colour" />
        <Carousel tone="dark" title="Dark" />
        <Carousel tone="light" title="Light" />

        <Text style={[styles.credit, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Built-in backgrounds are from{' '}
          <Text style={{ fontFamily: fonts.bold }} onPress={() => void Linking.openURL(UNSPLASH_URL)}>
            Unsplash
          </Text>
          , used under the Unsplash License.
        </Text>

        <UnsplashSheet visible={unsplashOpen} onClose={() => setUnsplashOpen(false)} />
        <GeneratedSheet visible={generatedOpen} onClose={() => setGeneratedOpen(false)} />
    </View>
  );
}

/** Credit for the Unsplash photo you're using: Photo by <name> on [logo] Unsplash. */
function UnsplashCredit() {
  const colors = useColors();
  const fonts = useFontFamily();
  const credit = useBackgroundStore((state) => state.unsplash);
  if (!credit) return null;
  return (
    <View style={styles.unsplashCredit}>
      <Text style={[styles.optionSub, { color: colors.textMuted, fontFamily: fonts.regular }]}>
        Photo by{' '}
        <Text style={{ color: colors.text, fontFamily: fonts.bold }} onPress={() => void Linking.openURL(withReferral(credit.photographerUrl))}>
          {credit.photographer}
        </Text>{' '}
        on
      </Text>
      <Pressable style={styles.unsplashBrand} onPress={() => void Linking.openURL(withReferral(credit.photoUrl))} hitSlop={6}>
        <UnsplashLogo size={11} color={colors.text} />
        <Text style={[styles.optionSub, { color: colors.text, fontFamily: fonts.bold }]}>Unsplash</Text>
      </Pressable>
    </View>
  );
}

/**
 * The Leaf background you're using, set as the phone's own wallpaper too - the
 * home screen (behind other apps) and / or the lock screen.
 */
function SetAsWallpaper() {
  const colors = useColors();
  const fonts = useFontFamily();
  const photoUri = useBackgroundStore((state) => state.photoUri);
  const [done, setDone] = useState<WallpaperScreen[]>([]);
  const [busy, setBusy] = useState<WallpaperScreen | null>(null);
  if (!photoUri) return null;

  const apply = async (which: WallpaperScreen) => {
    haptics.step();
    setBusy(which);
    let ok = false;
    try {
      ok = await setSystemWallpaper(photoUri, which);
    } catch {
      ok = false;
    }
    setBusy(null);
    if (ok) {
      haptics.success();
      setDone((all) => [...all, which]);
    } else {
      haptics.error();
    }
  };

  const button = (which: WallpaperScreen, label: string, Icon: typeof Smartphone) => (
    <PressableSurface key={which} material="inset" radius={16} style={styles.wallButton} onPress={() => void apply(which)} disabled={busy !== null}>
      {busy === which ? (
        <ActivityIndicator color={colors.textMuted} />
      ) : done.includes(which) ? (
        <Check size={17} color={colors.accent} strokeWidth={3} />
      ) : (
        <Icon size={17} color={colors.textMuted} />
      )}
      <Text style={[styles.wallLabel, { color: colors.text, fontFamily: fonts.medium }]}>{label}</Text>
    </PressableSurface>
  );

  return (
    <View style={styles.wallpaper}>
      <Text style={[styles.section, { color: colors.textMuted, fontFamily: fonts.semibold }]}>Use as phone wallpaper</Text>
      <View style={styles.wallRow}>
        {button('home', 'Home screen', Smartphone)}
        {button('lock', 'Lock screen', Lock)}
      </View>
    </View>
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
        haptics.step();
        void useBackgroundStore.getState().choosePreset(preset);
      }}
    >
      <View style={[styles.preview, { backgroundColor: colors.surface }]}>
        <Image
          source={presetPreview(preset)}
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
          By <Text style={{ color: colors.text, fontFamily: fonts.bold }}>{preset.photographer}</Text>
          {preset.source === 'unsplash' ? (
            <>
              {' '}on <Text style={{ color: colors.text, fontFamily: fonts.bold }}>Unsplash</Text>
            </>
          ) : null}
        </Text>
        {preset.source === 'bundled' ? (
          <Text style={[styles.link, styles.caption, { color: colors.textFaint, fontFamily: fonts.regular }]}>{preset.caption}</Text>
        ) : (
          <Text
            style={[styles.link, { color: colors.textFaint, fontFamily: fonts.regular }]}
            numberOfLines={1}
            onPress={() => {
              const url = presetPageUrl(preset);
              if (url) void Linking.openURL(url);
            }}
            suppressHighlighting
          >
            {`unsplash.com/photos/${preset.id}`}
          </Text>
        )}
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
  caption: {
    fontStyle: 'normal',
    textDecorationLine: 'none',
  },
  wallpaper: {
    gap: 10,
  },
  wallRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: SIDE - 4,
  },
  wallButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    paddingHorizontal: 10,
  },
  wallLabel: {
    fontSize: 13,
  },
  unsplashCredit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: SIDE,
  },
  unsplashBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  credit: {
    fontSize: 11,
    textAlign: 'center',
    paddingHorizontal: SIDE,
  },
});
