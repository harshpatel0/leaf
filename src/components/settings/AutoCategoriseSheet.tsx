import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { CATEGORY_PRESETS } from '@/consts/appCategories';
import { DRAWER_ICONS } from '@/consts/drawerIcons';
import { useTilesStore } from '@/data/tilesStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useVisibleApps } from '@/hooks/useVisibleApps';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { applyCategories, planCategories } from '@/utils/categorize';
import { haptics } from '@/utils/haptics';

const PREVIEW_ICONS = 6;

/**
 * Sorts apps into preset drawers (Productivity, Creativity, Social,
 * Entertainment, Lifestyle, Games), entirely on-device. Shows what would go
 * where before anything changes; reuses drawers you already have by name.
 */
export function AutoCategoriseSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const apps = useVisibleApps();
  const drawers = useTilesStore((state) => state.drawers);
  const colors = useColors();
  const fonts = useFontFamily();
  const [includeSorted, setIncludeSorted] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  const plan = useMemo(() => planCategories(apps, drawers, includeSorted), [apps, drawers, includeSorted]);
  const total = CATEGORY_PRESETS.reduce((sum, preset) => sum + plan.byCategory[preset.id].length, 0);

  const apply = () => {
    const placed = applyCategories(plan);
    haptics.confirm();
    setDone(placed);
  };

  const close = () => {
    setDone(null);
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={close} title="Auto-categorise">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Sorted on your phone from each app’s declared category, a built-in list of popular apps, and its name. Nothing is
          sent anywhere.
        </Text>

        {CATEGORY_PRESETS.map((preset) => {
          const members = plan.byCategory[preset.id];
          const Glyph = DRAWER_ICONS[preset.iconKey];
          return (
            <Surface key={preset.id} material="inset" radius={18} style={styles.row}>
              <Glyph size={18} color={members.length > 0 ? colors.text : colors.textFaint} />
              <View style={styles.rowText}>
                <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]}>{preset.name}</Text>
                <View style={styles.icons}>
                  {members.slice(0, PREVIEW_ICONS).map((app) =>
                    app.iconUri ? (
                      <Image key={app.packageName} source={{ uri: app.iconUri }} style={styles.icon} contentFit="contain" transition={0} />
                    ) : null,
                  )}
                  {members.length > PREVIEW_ICONS ? (
                    <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.medium }]}>
                      +{members.length - PREVIEW_ICONS}
                    </Text>
                  ) : null}
                  {members.length === 0 ? (
                    <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.regular }]}>Nothing new</Text>
                  ) : null}
                </View>
              </View>
              <Text style={[styles.count, { color: colors.textMuted, fontFamily: fonts.bold }]}>{members.length}</Text>
            </Surface>
          );
        })}

        {plan.unsorted.length > 0 ? (
          <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            {plan.unsorted.length} {plan.unsorted.length === 1 ? 'app doesn’t' : 'apps don’t'} fit a category and will stay in
            the Drawer page - add them to a drawer yourself any time.
          </Text>
        ) : null}

        <View style={styles.toggle}>
          <View style={styles.rowText}>
            <Text style={[styles.toggleLabel, { color: colors.text, fontFamily: fonts.medium }]}>Re-sort apps already in drawers</Text>
            <Text style={[styles.hintSmall, { color: colors.textFaint, fontFamily: fonts.regular }]}>
              Off: only apps not in any drawer are placed.
            </Text>
          </View>
          <Switch
            value={includeSorted}
            onValueChange={(on) => {
              setIncludeSorted(on);
              setDone(null);
            }}
            trackColor={{ false: colors.borderStrong, true: colors.accent }}
            thumbColor={includeSorted ? colors.accentInk : colors.text}
          />
        </View>

        <PressableSurface
          material={done === null && total > 0 ? 'accent' : 'inset'}
          radius={27}
          style={styles.apply}
          disabled={total === 0 || done !== null}
          onPress={apply}
        >
          <Text
            style={[
              styles.applyLabel,
              { color: done === null && total > 0 ? colors.accentInk : colors.textMuted, fontFamily: fonts.semibold },
            ]}
          >
            {done !== null
              ? `Done - ${done} ${done === 1 ? 'app' : 'apps'} sorted`
              : total > 0
                ? `Sort ${total} ${total === 1 ? 'app' : 'apps'} into drawers`
                : 'Nothing to sort'}
          </Text>
        </PressableSurface>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: 16,
    gap: 8,
    paddingBottom: 8,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 6,
    paddingBottom: 4,
  },
  hintSmall: {
    fontSize: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rowText: {
    flex: 1,
    gap: 6,
  },
  name: {
    fontSize: 15,
  },
  icons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  icon: {
    width: 22,
    height: 22,
  },
  more: {
    fontSize: 12,
  },
  count: {
    fontSize: 18,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  toggleLabel: {
    fontSize: 15,
  },
  apply: {
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  applyLabel: {
    fontSize: 16,
  },
});
