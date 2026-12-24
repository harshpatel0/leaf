import { FlashList } from '@shopify/flash-list';
import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { ArrowLeft, Check, ExternalLink, Heart, Layers, Lock, Search, Smartphone, X } from 'lucide-react-native';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { UNSPLASH_URL } from '@/consts/backgrounds';
import { unsplashKey, useBackgroundStore, useUnsplashKey } from '@/data/backgroundStore';
import { useConnectionsStore } from '@/data/connectionsStore';
import { useUnsplashSaved } from '@/data/unsplashSaved';
import {
  searchUnsplash,
  trackUnsplashDownload,
  UNSPLASH_DEVELOPERS_URL,
  unsplashScreenUrl,
  unsplashThumbUrl,
  withReferral,
  type UnsplashPhoto,
} from '@/data/unsplash';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { setSystemWallpaper, type WallpaperScreen } from '@/native/apps';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { UnsplashLogo } from '@/ui/UnsplashLogo';
import { haptics } from '@/utils/haptics';

const SIDE = 20;
const GAP = 8;
const COLUMNS = 3;

/**
 * Settings → Background → Unsplash: search Unsplash (or browse its Wallpapers
 * topic), pick a photo, and use it as Leaf's background or set it straight as
 * the phone's home / lock screen. Every photo is credited to its photographer
 * and Unsplash.
 */
export function UnsplashSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const key = useUnsplashKey();
  const [picked, setPicked] = useState<UnsplashPhoto | null>(null);

  // Back from a photo goes back to the results, not out of the sheet.
  const close = useCallback(() => {
    if (picked) setPicked(null);
    else onClose();
  }, [picked, onClose]);

  return (
    <Sheet visible={visible} onClose={close} title="Unsplash">
      {!key ? (
        <KeySetup />
      ) : picked ? (
        <PhotoDetail photo={picked} onBack={() => setPicked(null)} />
      ) : null}
      {/* Stays mounted under a picked photo, so the results and scroll are kept. */}
      {key ? (
        <View style={[styles.flex, picked ? styles.hidden : null]}>
          <Browser apiKey={key} onPick={setPicked} />
        </View>
      ) : null}
    </Sheet>
  );
}

function Browser({ apiKey, onPick }: { apiKey: string; onPick: (photo: UnsplashPhoto) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();

  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [photos, setPhotos] = useState<UnsplashPhoto[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSaved, setShowSaved] = useState(false);
  const saved = useUnsplashSaved((s) => s.photos);
  // Ignores a slow reply once a newer search has started.
  const request = useRef(0);

  const load = useCallback(
    async (q: string, p: number) => {
      const id = ++request.current;
      setLoading(true);
      setError(null);
      try {
        const result = await searchUnsplash(q, p, apiKey);
        if (id !== request.current) return;
        setPhotos((prev) => {
          if (p === 1) return result.photos;
          const seen = new Set(prev.map((photo) => photo.id));
          return [...prev, ...result.photos.filter((photo) => !seen.has(photo.id))];
        });
        setPage(p);
        setMore(result.more);
      } catch (e) {
        if (id !== request.current) return;
        setError(e instanceof Error ? e.message : 'Unsplash couldn’t be reached');
        // A new search that failed: don't leave the last one's photos under its name.
        if (p === 1) {
          setPhotos([]);
          setMore(false);
        }
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [apiKey],
  );

  useEffect(() => {
    void load(query, 1);
  }, [load, query]);

  const submit = () => {
    const q = text.trim();
    if (q !== query) setQuery(q);
    // The same search again after it failed: try once more.
    else if (error && photos.length === 0) void load(q, 1);
  };

  return (
    <View style={styles.flex}>
      <Surface material="card" radius={20} style={styles.searchField}>
        <Search size={17} color={colors.textMuted} />
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          returnKeyType="search"
          placeholder="Search Unsplash"
          placeholderTextColor={colors.textFaint}
          autoCorrect={false}
          style={[styles.input, { color: colors.text, fontFamily: fonts.medium }]}
        />
        {text ? (
          <Pressable
            hitSlop={10}
            onPress={() => {
              setText('');
              setQuery('');
            }}
          >
            <X size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
        <Pressable
          hitSlop={10}
          onPress={() => {
            haptics.step();
            setShowSaved((on) => !on);
          }}
        >
          <Heart size={18} color={showSaved ? colors.accent : colors.textMuted} fill={showSaved ? colors.accent : 'none'} />
        </Pressable>
      </Surface>

      {/* Virtualised: only the photos on screen are mounted and decoded, however many pages have been loaded. */}
      <FlashList
        style={styles.flex}
        data={showSaved ? saved : photos}
        keyExtractor={(photo) => photo.id}
        numColumns={COLUMNS}
        renderItem={({ item }) => <PhotoTile photo={item} onPick={onPick} />}
        contentContainerStyle={styles.results}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <Text style={[styles.section, { color: colors.textMuted, fontFamily: fonts.semibold }]}>
            {showSaved ? `Saved (${saved.length})` : query ? `“${query}”` : 'Wallpapers'}
          </Text>
        }
        ListFooterComponent={
          <View style={styles.footer}>
            {showSaved ? (
              saved.length === 0 ? (
                <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>Tap the heart on a photo to keep it here</Text>
              ) : null
            ) : error && !more ? (
              <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>{error}</Text>
            ) : loading ? (
              <ActivityIndicator color={colors.textMuted} style={styles.spinner} />
            ) : photos.length === 0 ? (
              <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>Nothing on Unsplash for that</Text>
            ) : more ? (
              <>
                {/* The next page didn't load: say so, and keep the button to try again. */}
                {error ? <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>{error}</Text> : null}
                <PressableSurface material="inset" radius={16} style={styles.more} onPress={() => void load(query, page + 1)}>
                  <Text style={[styles.moreText, { color: colors.text, fontFamily: fonts.medium }]}>Load more</Text>
                </PressableSurface>
              </>
            ) : null}

            <PoweredBy />
          </View>
        }
      />
    </View>
  );
}

/** One thumbnail. Memoised and recycled by the list, so scrolling and loading more don't redo the ones already drawn. */
const PhotoTile = memo(function PhotoTile({ photo, onPick }: { photo: UnsplashPhoto; onPick: (photo: UnsplashPhoto) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const liked = useUnsplashSaved((s) => s.photos.some((p) => p.id === photo.id));
  return (
    <View style={styles.cell}>
      <Pressable
        onPress={() => {
          haptics.step();
          onPick(photo);
        }}
        style={[styles.tile, { backgroundColor: photo.color ?? colors.surface }]}
      >
        <Image
          source={{ uri: unsplashThumbUrl(photo) }}
          recyclingKey={photo.id}
          placeholder={photo.blur_hash ? { blurhash: photo.blur_hash } : undefined}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
        />
        <Text style={[styles.tileName, { fontFamily: fonts.medium }]} numberOfLines={1}>
          {photo.user.name}
        </Text>
        <Pressable
          hitSlop={8}
          style={styles.heart}
          onPress={() => {
            haptics.step();
            useUnsplashSaved.getState().toggle(photo);
          }}
        >
          <Heart size={18} color={liked ? colors.accent : '#FFFFFF'} fill={liked ? colors.accent : 'rgba(0,0,0,0.25)'} />
        </Pressable>
      </Pressable>
    </View>
  );
});

/** "Photos from [logo] Unsplash", linked to Unsplash. */
function PoweredBy() {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Pressable style={styles.powered} onPress={() => void Linking.openURL(UNSPLASH_URL)} hitSlop={6}>
      <Text style={[styles.poweredText, { color: colors.textFaint, fontFamily: fonts.regular }]}>Photos from</Text>
      <UnsplashLogo size={12} color={colors.textMuted} />
      <Text style={[styles.poweredText, { color: colors.textMuted, fontFamily: fonts.bold }]}>Unsplash</Text>
    </Pressable>
  );
}

/** One photo, big: its credit, and where to use it. */
function PhotoDetail({ photo, onBack }: { photo: UnsplashPhoto; onBack: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { height } = useWindowDimensions();
  const inLeaf = useBackgroundStore((state) => state.source === 'photo' && state.unsplash?.id === photo.id);
  const downloading = useBackgroundStore((state) => state.unsplashDownloadingId === photo.id);
  const [busy, setBusy] = useState<WallpaperScreen | null>(null);
  const [done, setDone] = useState<WallpaperScreen[]>([]);
  const [failed, setFailed] = useState(false);
  const liked = useUnsplashSaved((s) => s.photos.some((p) => p.id === photo.id));

  const applyInLeaf = async () => {
    haptics.step();
    setFailed(false);
    const ok = await useBackgroundStore.getState().chooseUnsplash(photo);
    if (ok) haptics.success();
    else {
      haptics.error();
      setFailed(true);
    }
  };

  const setAs = async (which: WallpaperScreen) => {
    haptics.step();
    setBusy(which);
    setFailed(false);
    let ok = false;
    try {
      ok = await setSystemWallpaper(await downloadForWallpaper(photo), which);
    } catch {
      ok = false;
    }
    setBusy(null);
    if (ok) {
      haptics.success();
      setDone((prev) => [...prev, which]);
    } else {
      haptics.error();
      setFailed(true);
    }
  };

  const action = (label: string, Icon: typeof Smartphone, onPress: () => void, working: boolean, finished: boolean) => (
    <PressableSurface material="inset" radius={16} style={styles.action} onPress={onPress} disabled={busy !== null || downloading}>
      {working ? (
        <ActivityIndicator color={colors.textMuted} />
      ) : finished ? (
        <Check size={17} color={colors.accent} strokeWidth={3} />
      ) : (
        <Icon size={17} color={colors.textMuted} />
      )}
      <Text style={[styles.actionLabel, { color: colors.text, fontFamily: fonts.medium }]}>{label}</Text>
    </PressableSurface>
  );

  const open = (url: string) => void Linking.openURL(withReferral(url));

  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.detail} showsVerticalScrollIndicator={false}>
      <View style={styles.detailTop}>
        <Pressable onPress={onBack} hitSlop={10} style={styles.back}>
          <ArrowLeft size={18} color={colors.textMuted} />
          <Text style={[styles.backText, { color: colors.textMuted, fontFamily: fonts.medium }]}>Results</Text>
        </Pressable>
        <Pressable
          hitSlop={10}
          onPress={() => {
            haptics.step();
            useUnsplashSaved.getState().toggle(photo);
          }}
        >
          <Heart size={22} color={liked ? colors.accent : colors.textMuted} fill={liked ? colors.accent : 'none'} />
        </Pressable>
      </View>

      <View style={[styles.big, { height: Math.min(420, height * 0.45), backgroundColor: photo.color ?? colors.surface }]}>
        <Image
          source={{ uri: photo.urls.regular }}
          placeholder={photo.blur_hash ? { blurhash: photo.blur_hash } : { uri: unsplashThumbUrl(photo) }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={200}
        />
      </View>

      {/* Unsplash's attribution: Photo by <photographer> on <Unsplash>, both linked. */}
      <View style={styles.credit}>
        <Text style={[styles.creditText, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          Photo by{' '}
          <Text style={{ color: colors.text, fontFamily: fonts.bold }} onPress={() => open(photo.user.links.html)}>
            {photo.user.name}
          </Text>{' '}
          on
        </Text>
        <Pressable style={styles.creditBrand} onPress={() => void Linking.openURL(UNSPLASH_URL)} hitSlop={6}>
          <UnsplashLogo size={13} color={colors.text} />
          <Text style={[styles.creditText, { color: colors.text, fontFamily: fonts.bold }]}>Unsplash</Text>
        </Pressable>
        <Pressable onPress={() => open(photo.links.html)} hitSlop={8} style={styles.creditLink}>
          <ExternalLink size={14} color={colors.textFaint} />
        </Pressable>
      </View>
      {photo.description ? (
        <Text style={[styles.description, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={2}>
          {photo.description}
        </Text>
      ) : null}

      <View style={styles.actions}>
        {action('Use as Leaf background', Layers, () => void applyInLeaf(), downloading, inLeaf)}
        <View style={styles.actionRow}>
          {action('Home screen', Smartphone, () => void setAs('home'), busy === 'home', done.includes('home'))}
          {action('Lock screen', Lock, () => void setAs('lock'), busy === 'lock', done.includes('lock'))}
        </View>
      </View>
      {failed ? (
        <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>Couldn’t get that photo - try again</Text>
      ) : null}
    </ScrollView>
  );
}

/** Downloads the screen-sized photo once (cache) for setting as the phone's wallpaper. */
async function downloadForWallpaper(photo: UnsplashPhoto): Promise<string> {
  const key = unsplashKey();
  const target = new File(Paths.cache, `unsplash-${photo.id}.jpg`);
  if (!target.exists) {
    try {
      await File.downloadFileAsync(unsplashScreenUrl(photo), target);
    } catch (e) {
      // Don't leave half a file behind to be mistaken for the picture next time.
      if (target.exists) target.delete();
      throw e;
    }
  }
  if (key) trackUnsplashDownload(photo, key);
  return target.uri;
}

/** No key built in: ask for your own (free) Unsplash access key. */
function KeySetup() {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState('');
  const save = () => {
    if (text.trim()) useConnectionsStore.getState().setKey('unsplash', text);
  };

  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.setup} keyboardShouldPersistTaps="handled">
      <View style={styles.setupLogo}>
        <UnsplashLogo size={36} color={colors.text} />
      </View>
      <Text style={[styles.setupText, { color: colors.textMuted, fontFamily: fonts.regular }]}>
        Searching Unsplash needs an access key. It’s free: make an app at unsplash.com/developers and paste its Access Key
        here. It stays on this phone, in Settings → Connections.
      </Text>
      <Surface material="inset" radius={17} style={styles.keyField}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={save}
          returnKeyType="done"
          placeholder="Access Key"
          placeholderTextColor={colors.textFaint}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.input, { color: colors.text, fontFamily: fonts.medium }]}
        />
      </Surface>
      <View style={styles.setupButtons}>
        <PressableSurface material="inset" radius={15} onPress={() => void Linking.openURL(UNSPLASH_DEVELOPERS_URL)} style={styles.link}>
          <ExternalLink size={13} color={colors.text} />
          <Text style={[styles.linkText, { color: colors.text, fontFamily: fonts.medium }]}>Get a key</Text>
        </PressableSurface>
        <PressableSurface material="inset" radius={15} onPress={save} style={styles.link} disabled={!text.trim()}>
          <Check size={13} color={text.trim() ? colors.accent : colors.textFaint} />
          <Text style={[styles.linkText, { color: text.trim() ? colors.text : colors.textFaint, fontFamily: fonts.medium }]}>
            Save
          </Text>
        </PressableSurface>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flexShrink: 1,
  },
  hidden: {
    display: 'none',
  },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 44,
    paddingHorizontal: 14,
    marginHorizontal: SIDE,
    marginBottom: 12,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  // The cells carry half the gap each side, so the grid sits SIDE in from the edge.
  results: {
    paddingHorizontal: SIDE - GAP / 2,
    paddingBottom: 8,
  },
  cell: {
    paddingHorizontal: GAP / 2,
    paddingBottom: GAP,
  },
  footer: {
    paddingHorizontal: GAP / 2,
    gap: 12,
  },
  section: {
    paddingHorizontal: GAP / 2,
    paddingBottom: 12,
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  tile: {
    aspectRatio: 9 / 16,
    borderRadius: 14,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  heart: { position: 'absolute', top: 6, right: 6 },
  tileName: {
    color: '#FFFFFF',
    fontSize: 10,
    paddingHorizontal: 7,
    paddingVertical: 5,
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowRadius: 4,
  },
  spinner: {
    paddingVertical: 16,
  },
  note: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 12,
  },
  more: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: {
    fontSize: 14,
  },
  powered: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
  },
  poweredText: {
    fontSize: 11,
  },
  detail: {
    paddingHorizontal: SIDE,
    paddingBottom: 8,
    gap: 12,
  },
  detailTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  backText: {
    fontSize: 14,
  },
  big: {
    aspectRatio: 9 / 18,
    alignSelf: 'center',
    borderRadius: 22,
    overflow: 'hidden',
  },
  credit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  creditBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  creditText: {
    fontSize: 14,
  },
  creditLink: {
    marginLeft: 4,
  },
  description: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
  actions: {
    gap: 8,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    paddingHorizontal: 10,
  },
  actionLabel: {
    fontSize: 13,
  },
  setup: {
    paddingHorizontal: SIDE,
    paddingBottom: 12,
    gap: 12,
  },
  setupLogo: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  setupText: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  keyField: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    paddingHorizontal: 14,
  },
  setupButtons: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 14,
  },
  linkText: {
    fontSize: 13,
  },
});
