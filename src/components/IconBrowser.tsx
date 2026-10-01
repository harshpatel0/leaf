import { Image } from 'expo-image';
import { ChevronLeft, Search } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useIconPackStore } from '@/data/iconPackStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { listIconPackIcons, listIconPacks, renderIconPackIcon, type IconPackSummary } from '@/native/iconpack';
import { PressableSurface, Surface } from '@/ui/Surface';

const COLUMNS = 5;

/** Icons already drawn this session, by `pack/name` (null = the pack has no such drawable). */
const drawn = new Map<string, string | null>();

interface IconBrowserProps {
  /** Picked: the `file://` URI of the icon, drawn by the pack. */
  onPick: (uri: string) => void;
  onBack: () => void;
}

/**
 * Every icon of an installed icon pack, in a grid: choose the pack, search by name, tap one.
 * Icons are only drawn as they scroll into view - a pack can ship thousands.
 */
export function IconBrowser({ onPick, onBack }: IconBrowserProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const chosenPacks = useIconPackStore((state) => state.selectedPacks);
  const [packs, setPacks] = useState<IconPackSummary[] | null>(null);
  const [pack, setPack] = useState<string | null>(null);
  const [names, setNames] = useState<string[] | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    listIconPacks()
      .then((found) => {
        if (cancelled) return;
        setPacks(found);
        // Start on the pack you already use, else the first.
        setPack((found.find((p) => chosenPacks.includes(p.packageName)) ?? found[0])?.packageName ?? null);
      })
      .catch(() => !cancelled && setPacks([]));
    return () => {
      cancelled = true;
    };
    // Which pack to start on is only worked out once, when this opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!pack) return;
    let cancelled = false;
    setNames(null);
    listIconPackIcons(pack)
      .then((list) => !cancelled && setNames(list))
      .catch(() => !cancelled && setNames([]));
    return () => {
      cancelled = true;
    };
  }, [pack]);

  const shown = useMemo(() => {
    if (!names) return [];
    const q = query.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
    return q ? names.filter((name) => name.toLowerCase().replace(/[\s_-]+/g, ' ').includes(q)) : names;
  }, [names, query]);

  return (
    <View style={styles.body}>
      <Pressable onPress={onBack} style={styles.back} hitSlop={8}>
        <ChevronLeft size={18} color={colors.textMuted} />
        <Text style={[styles.backLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Icon packs</Text>
      </Pressable>

      {packs && packs.length === 0 ? (
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          No icon packs installed. Install one from the Play Store and it will show up here.
        </Text>
      ) : null}

      {packs && packs.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.packs}>
          {packs.map((p) => (
            <PressableSurface
              key={p.packageName}
              material={p.packageName === pack ? 'accent' : 'inset'}
              radius={16}
              style={styles.packChip}
              onPress={() => {
                setQuery('');
                setPack(p.packageName);
              }}
            >
              <Text
                style={[styles.packLabel, { color: p.packageName === pack ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}
                numberOfLines={1}
              >
                {p.name}
              </Text>
            </PressableSurface>
          ))}
        </ScrollView>
      ) : null}

      {pack ? (
        <>
          <Surface material="inset" radius={18} style={styles.search}>
            <Search size={16} color={colors.textFaint} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search icons - chrome, camera…"
              placeholderTextColor={colors.textFaint}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.searchInput, { color: colors.text, fontFamily: fonts.regular }]}
            />
          </Surface>

          {names === null ? (
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>Reading the pack…</Text>
          ) : shown.length === 0 ? (
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
              {names.length === 0 ? 'This pack doesn’t list its icons.' : `Nothing matches “${query.trim()}”.`}
            </Text>
          ) : (
            <>
              <Text style={[styles.count, { color: colors.textFaint, fontFamily: fonts.regular }]}>
                {shown.length} icon{shown.length === 1 ? '' : 's'}
              </Text>
              <FlatList
                key={pack}
                data={shown}
                numColumns={COLUMNS}
                keyExtractor={(name) => name}
                style={styles.grid}
                keyboardShouldPersistTaps="handled"
                initialNumToRender={30}
                maxToRenderPerBatch={30}
                windowSize={5}
                removeClippedSubviews
                renderItem={({ item }) => <IconCell pack={pack} name={item} onPick={onPick} />}
              />
            </>
          )}
        </>
      ) : null}
    </View>
  );
}

function IconCell({ pack, name, onPick }: { pack: string; name: string; onPick: (uri: string) => void }) {
  const key = `${pack}/${name}`;
  const [uri, setUri] = useState<string | null | undefined>(drawn.get(key));

  useEffect(() => {
    if (drawn.has(key)) return;
    let cancelled = false;
    renderIconPackIcon(pack, name)
      .catch(() => null)
      .then((result) => {
        drawn.set(key, result);
        if (!cancelled) setUri(result);
      });
    return () => {
      cancelled = true;
    };
  }, [key, pack, name]);

  return (
    <Pressable style={styles.cell} disabled={!uri} onPress={() => uri && onPick(uri)}>
      <Surface material="inset" radius={16} style={styles.cellBox}>
        {uri ? <Image source={{ uri }} style={styles.cellImage} contentFit="contain" transition={0} /> : null}
      </Surface>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 16,
    gap: 12,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 4,
  },
  backLabel: {
    fontSize: 14,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
    paddingVertical: 8,
  },
  packs: {
    gap: 8,
  },
  packChip: {
    paddingHorizontal: 14,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  packLabel: {
    fontSize: 13,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    paddingHorizontal: 16,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  count: {
    fontSize: 12,
  },
  grid: {
    maxHeight: 320,
  },
  cell: {
    width: `${100 / COLUMNS}%`,
    alignItems: 'center',
    paddingVertical: 5,
  },
  cellBox: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellImage: {
    width: 42,
    height: 42,
  },
});
