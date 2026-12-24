import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { ArrowUp, Check } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useIconPackStore } from '@/data/iconPackStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { iconPackCoverage, listIconPacks, type IconPackSummary } from '@/native/iconpack';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface } from '@/ui/Surface';

/**
 * Choose any number of installed icon packs, in priority order: each app takes
 * its icon from the highest pack that has one, else keeps its system icon.
 * Picking a pack switches the icon style to Icon packs.
 */
export function IconPackSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const selectedPacks = useIconPackStore((state) => state.selectedPacks);
  const isResolving = useIconPackStore((state) => state.isResolving);
  const { togglePack, movePackUp } = useIconPackStore.getState();
  const colors = useColors();
  const fonts = useFontFamily();
  const [packs, setPacks] = useState<IconPackSummary[] | null>(null);
  /** Pack → the installed apps it has icons for. */
  const [covered, setCovered] = useState<Map<string, Set<string>>>(new Map());
  const apps = useInstalledAppsStore((state) => state.apps);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    listIconPacks()
      .then((result) => !cancelled && setPacks(result))
      .catch(() => !cancelled && setPacks([]));
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || !packs || packs.length === 0) return;
    let cancelled = false;
    const targets = apps.map((app) => ({ packageName: app.packageName, activityName: app.activityName }));
    void Promise.all(
      packs.map(async (pack) => [pack.packageName, await iconPackCoverage(pack.packageName, targets).catch(() => null)] as const),
    ).then((results) => {
      if (cancelled) return;
      const next = new Map<string, Set<string>>();
      for (const [pkg, list] of results) if (list) next.set(pkg, new Set(list));
      setCovered(next);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, packs, apps]);

  const byPackage = useMemo(() => new Map((packs ?? []).map((pack) => [pack.packageName, pack])), [packs]);
  // Selected packs that are still installed, in priority order; then the rest A–Z.
  const selected = selectedPacks.map((pkg) => byPackage.get(pkg)).filter((p): p is IconPackSummary => !!p);
  const others = (packs ?? []).filter((pack) => !selectedPacks.includes(pack.packageName));

  const total = apps.length;
  const percent = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
  // Down the priority list: what each selected pack adds that the ones above don't.
  const themedSoFar = new Set<string>();
  const adds = selected.map((pack) => {
    let added = 0;
    for (const pkg of covered.get(pack.packageName) ?? []) {
      if (!themedSoFar.has(pkg)) {
        themedSoFar.add(pkg);
        added += 1;
      }
    }
    return added;
  });
  const knowsCoverage = covered.size > 0;

  const toggle = (pkg: string) => {
    const adding = !selectedPacks.includes(pkg);
    togglePack(pkg);
    if (adding) useUiStore.getState().setIconSource('iconpack');
  };

  // Above the pack shown over it. A chosen pack that has since been uninstalled keeps its (unseen) place, so one step may not do it.
  const raise = (pkg: string, above: string) => {
    const place = (p: string) => useIconPackStore.getState().selectedPacks.indexOf(p);
    while (place(above) !== -1 && place(pkg) > place(above)) movePackUp(pkg);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Icon packs">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Pick one or more - they stack in order. Each app takes its icon from the highest pack that has one (raise a pack with ↑); packs lower down fill in the rest, and apps none cover keep their own icon.
        </Text>

        {knowsCoverage && selected.length > 0 ? (
          <Text style={[styles.total, { color: colors.text, fontFamily: fonts.semibold }]}>
            {`Your packs theme ${percent(themedSoFar.size)}% of your apps`}
            <Text style={{ color: colors.textFaint, fontFamily: fonts.regular }}>{`  ${themedSoFar.size} of ${total}`}</Text>
          </Text>
        ) : null}

        {packs === null ? (
          <ActivityIndicator color={colors.textMuted} style={styles.loading} />
        ) : packs.length === 0 ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyText, { color: colors.textMuted, fontFamily: fonts.regular }]}>
              No icon packs installed. Leaf reads packs made for Nova, ADW and most other launchers.
            </Text>
            <Pressable
              onPress={() => void Linking.openURL('market://search?q=icon%20pack&c=apps')}
              style={({ pressed }) => [styles.findButton, { backgroundColor: colors.text, opacity: pressed ? 0.85 : 1 }]}
            >
              <Text style={[styles.findLabel, { color: colors.backgroundSolid, fontFamily: fonts.semibold }]}>
                Find icon packs
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            {selected.map((pack, index) => (
              <PackRow
                key={pack.packageName}
                pack={pack}
                rank={index + 1}
                coverage={covered.has(pack.packageName) ? percent(covered.get(pack.packageName)?.size ?? 0) : undefined}
                adds={index > 0 && knowsCoverage ? adds[index] : undefined}
                onToggle={() => toggle(pack.packageName)}
                onRaise={index > 0 ? () => raise(pack.packageName, selected[index - 1].packageName) : undefined}
              />
            ))}
            {selected.length > 0 && others.length > 0 ? (
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
            ) : null}
            {others.map((pack) => (
              <PackRow
                key={pack.packageName}
                pack={pack}
                coverage={covered.has(pack.packageName) ? percent(covered.get(pack.packageName)?.size ?? 0) : undefined}
                onToggle={() => toggle(pack.packageName)}
              />
            ))}
          </>
        )}

        {isResolving ? (
          <View style={styles.resolving}>
            <ActivityIndicator size="small" color={colors.textFaint} />
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>Applying icons…</Text>
          </View>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

function PackRow({
  pack,
  rank,
  coverage,
  adds,
  onToggle,
  onRaise,
}: {
  pack: IconPackSummary;
  /** 1-based priority when selected. */
  rank?: number;
  /** Percent of installed apps it has icons for. */
  coverage?: number;
  /** Below the first pick: apps it themes that the packs above it don't. */
  adds?: number;
  onToggle: () => void;
  onRaise?: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const isSelected = rank !== undefined;

  return (
    <Pressable onPress={onToggle} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.tilePressed }]}>
      {pack.previewIconUri ? (
        <Image source={{ uri: pack.previewIconUri }} style={styles.preview} contentFit="contain" transition={0} />
      ) : (
        <View style={[styles.preview, { backgroundColor: colors.surfaceElevated, borderRadius: 20 }]} />
      )}
      <View style={styles.rowText}>
        <Text style={[styles.name, { color: colors.text, fontFamily: fonts.regular }]} numberOfLines={1}>
          {pack.name}
        </Text>
        <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
          {pack.iconCount > 0
            ? coverage !== undefined
              ? `Themes ${coverage}% of your apps`
              : `${pack.iconCount.toLocaleString()} icons`
            : 'Couldn’t read this pack'}
          {isSelected ? ` · #${rank}` : ''}
          {adds !== undefined ? ` · fills in ${adds}` : ''}
        </Text>
      </View>
      {onRaise ? (
        <PressableSurface material="inset" radius={16} onPress={onRaise} hitSlop={10} style={styles.raise}>
          <ArrowUp size={16} color={colors.text} />
        </PressableSurface>
      ) : null}
      <View
        style={[
          styles.check,
          isSelected ? { backgroundColor: colors.accent, borderColor: colors.accent } : { borderColor: colors.textFaint },
        ]}
      >
        {isSelected ? <Check size={14} color={colors.accentInk} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  loading: {
    paddingVertical: 32,
  },
  empty: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 16,
    alignItems: 'flex-start',
  },
  emptyText: {
    fontSize: 15,
    lineHeight: 21,
  },
  findButton: {
    height: 46,
    paddingHorizontal: 22,
    borderRadius: 23,
    justifyContent: 'center',
  },
  findLabel: {
    fontSize: 15,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 16,
  },
  preview: {
    width: 40,
    height: 40,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 16,
  },
  sub: {
    fontSize: 12,
  },
  raise: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 8,
    marginHorizontal: 12,
  },
  total: {
    fontSize: 15,
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  resolving: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 12,
  },
});
