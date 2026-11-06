import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Search } from 'lucide-react-native';

import { useRootSheetStore, useRootStore } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { addAndroidWidget, listWidgetProviders, type AndroidWidgetProvider } from '@/native/widgets';
import type { AndroidWidgetData } from '@/root/widgets/AndroidWidget';
import { Sheet } from '@/ui/Sheet';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/**
 * Every installed Android widget, grouped by app, with its preview. Picking
 * one binds it (Android may ask to allow Canopy to create widgets, once), runs
 * its setup if it has one, and drops it on Root at its default size.
 */
export function AndroidWidgetPicker() {
  const open = useRootSheetStore((state) => state.androidPickerOpen);
  const setOpen = useRootSheetStore((state) => state.setAndroidPickerOpen);
  const colors = useColors();
  const fonts = useFontFamily();
  const [providers, setProviders] = useState<AndroidWidgetProvider[] | null>(null);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    listWidgetProviders()
      .then((list) => !cancelled && setProviders(list))
      .catch(() => !cancelled && setProviders([]));
    return () => {
      cancelled = true;
    };
  }, [open]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, AndroidWidgetProvider[]>();
    for (const p of providers ?? []) {
      if (q && !`${p.appLabel} ${p.label}`.toLowerCase().includes(q)) continue;
      const list = map.get(p.appLabel);
      if (list) list.push(p);
      else map.set(p.appLabel, [p]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [providers, query]);

  const add = async (p: AndroidWidgetProvider) => {
    haptics.step();
    setAdding(p.provider);
    const widgetId = await addAndroidWidget(p.provider).catch(() => null);
    setAdding(null);
    if (widgetId === null) return;
    const data: AndroidWidgetData = {
      widgetId,
      provider: p.provider,
      label: p.label,
      appLabel: p.appLabel,
      heightDp: Math.max(p.minHeightDp, 110),
      minHeightDp: Math.max(40, p.resizesVertically ? p.minResizeHeightDp : p.minHeightDp),
      maxHeightDp: p.resizesVertically ? p.maxResizeHeightDp : Math.max(p.minHeightDp, 110),
      minWidthDp: p.minWidthDp,
      hasConfigure: p.hasConfigure,
    };
    useRootStore.getState().addCard('android', data as unknown as Record<string, unknown>);
    setOpen(false);
  };

  return (
    <Sheet visible={open} onClose={() => setOpen(false)} title="Android widgets">
      <View style={styles.body}>
        <Surface material="card" radius={22} style={styles.search}>
          <Search size={16} color={colors.textFaint} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search widgets"
            placeholderTextColor={colors.textFaint}
            style={[styles.searchInput, { color: colors.text, fontFamily: fonts.regular }]}
          />
        </Surface>
        {providers === null ? <ActivityIndicator color={colors.textFaint} style={styles.loading} /> : null}
        <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
          {groups.map(([app, list]) => (
            <View key={app} style={styles.group}>
              <Text style={[styles.app, { color: colors.textMuted, fontFamily: fonts.semibold }]}>{app}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                {list.map((p) => (
                  <Pressable key={p.provider} onPress={() => void add(p)} style={styles.item} disabled={adding !== null}>
                    <Surface material="inset" radius={16} style={styles.preview}>
                      {p.previewUri ? (
                        <Image source={{ uri: p.previewUri }} style={styles.previewImage} contentFit="contain" transition={100} />
                      ) : null}
                      {adding === p.provider ? <ActivityIndicator color={colors.accent} style={StyleSheet.absoluteFill} /> : null}
                    </Surface>
                    <Text style={[styles.label, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={2}>
                      {p.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ))}
          {providers !== null && groups.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textFaint, fontFamily: fonts.regular }]}>No widgets found.</Text>
          ) : null}
        </ScrollView>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 16,
    gap: 10,
    flexShrink: 1,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  loading: {
    paddingVertical: 24,
  },
  scroll: {
    flexShrink: 1,
  },
  list: {
    gap: 16,
    paddingBottom: 8,
  },
  group: {
    gap: 8,
  },
  app: {
    fontSize: 13,
    paddingHorizontal: 4,
  },
  row: {
    gap: 10,
  },
  item: {
    width: 140,
    gap: 6,
  },
  preview: {
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImage: {
    width: '86%',
    height: '86%',
  },
  label: {
    fontSize: 12,
  },
  empty: {
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 20,
  },
});
