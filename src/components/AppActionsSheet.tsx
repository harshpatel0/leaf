import { ChevronLeft, ChevronRight, Eye, EyeOff, Info, Pin, PinOff, RectangleHorizontal, Square, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppShortcuts } from '@/components/AppShortcuts';
import { DRAWER_ICONS } from '@/consts/drawerIcons';
import { DEFAULT_TILE_SETTINGS, findDrawerOf, useTilesStore, type TileStyle } from '@/data/tilesStore';
import { useAppActions } from '@/hooks/useAppActions';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Radio, Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';

interface AppActionsSheetProps {
  app: { packageName: string; label: string } | null;
  onClose: () => void;
}

const STYLE_OPTIONS: { value: TileStyle; label: string }[] = [
  { value: 'classic', label: 'Classic' },
  { value: 'highlight', label: 'Highlight' },
  { value: 'marker', label: 'Marker' },
];

/**
 * Per-app long-press sheet, shared by Tiles and Drawer: tile style (Classic /
 * Highlight / Marker, plus Wide), which drawer it lives in, and pin / hide /
 * info / uninstall on top, and every shortcut the app exposes underneath.
 * The forerunner of the full app-details page.
 */
export function AppActionsSheet({ app, onClose }: AppActionsSheetProps) {
  // Keep the last app around so the sheet can animate out after `app` clears.
  const [shown, setShown] = useState(app);
  const [mode, setMode] = useState<'main' | 'drawer'>('main');
  useEffect(() => {
    if (app) {
      setShown(app);
      setMode('main');
    }
  }, [app]);

  const packageName = shown?.packageName ?? '';
  const actions = useAppActions(packageName);
  const settings = useTilesStore((state) => state.tileSettings[packageName] ?? DEFAULT_TILE_SETTINGS);
  const drawers = useTilesStore((state) => state.drawers);
  const { setTileStyle, setTileWide, moveAppToDrawer } = useTilesStore.getState();
  const currentDrawer = findDrawerOf(drawers, packageName);
  const colors = useColors();
  const fonts = useFontFamily();

  const run = (action: () => void) => {
    action();
    onClose();
  };

  return (
    <Sheet visible={app !== null} onClose={onClose} title={shown?.label}>
      {mode === 'main' ? (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
          <View style={styles.styles}>
            {STYLE_OPTIONS.map((option) => (
              <StylePreview
                key={option.value}
                label={option.label}
                tileStyle={option.value}
                selected={settings.style === option.value}
                onPress={() => setTileStyle(packageName, option.value)}
              />
            ))}
            <Pressable style={styles.styleOption} onPress={() => setTileWide(packageName, !settings.wide)}>
              <View
                style={[
                  styles.preview,
                  { backgroundColor: colors.surfaceElevated, borderColor: settings.wide ? colors.accent : 'transparent' },
                ]}
              >
                {settings.wide ? (
                  <RectangleHorizontal size={26} color={colors.accent} />
                ) : (
                  <Square size={22} color={colors.textMuted} />
                )}
              </View>
              <Text style={[styles.styleLabel, { color: colors.text, fontFamily: fonts.medium }]}>
                {settings.wide ? 'Wide' : 'Narrow'}
              </Text>
            </Pressable>
          </View>

          <PressableSurface material="inset" radius={18} onPress={() => setMode('drawer')} style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]}>Drawer</Text>
            <Text style={[styles.rowValue, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
              {currentDrawer?.name ?? 'None'}
            </Text>
            <ChevronRight size={18} color={colors.textFaint} />
          </PressableSurface>

          <Surface material="inset" radius={22} style={styles.actions}>
            <ActionButton
              icon={actions.isPinned ? <PinOff size={20} color={colors.text} /> : <Pin size={20} color={colors.text} />}
              label={actions.isPinned ? 'Unpin' : 'Pin'}
              onPress={() => run(actions.togglePin)}
            />
            <ActionButton
              icon={actions.isHidden ? <Eye size={20} color={colors.text} /> : <EyeOff size={20} color={colors.text} />}
              label={actions.isHidden ? 'Unhide' : 'Hide'}
              onPress={() => run(actions.isHidden ? actions.unhideApp : actions.hideApp)}
            />
            <ActionButton icon={<Info size={20} color={colors.text} />} label="Info" onPress={() => run(actions.openAppDetails)} />
            <ActionButton
              icon={<Trash2 size={20} color={colors.danger} />}
              label="Delete"
              labelColor={colors.danger}
              onPress={() => run(actions.uninstallApp)}
            />
          </Surface>

          {/* All of the app's shortcuts, beneath its settings. */}
          <AppShortcuts packageName={packageName} onLaunched={onClose} />
        </ScrollView>
      ) : (
        <View style={styles.body}>
          <Pressable onPress={() => setMode('main')} style={styles.back} hitSlop={8}>
            <ChevronLeft size={18} color={colors.textMuted} />
            <Text style={[styles.backLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Move to drawer</Text>
          </Pressable>
          <ScrollView style={styles.drawerList}>
            <DrawerChoice
              label="None"
              selected={!currentDrawer}
              onPress={() => {
                moveAppToDrawer(packageName, null);
                setMode('main');
              }}
            />
            {drawers.map((drawer) => {
              const Glyph = DRAWER_ICONS[drawer.iconKey];
              return (
                <DrawerChoice
                  key={drawer.id}
                  label={drawer.name}
                  icon={Glyph ? <Glyph size={18} color={colors.textMuted} /> : null}
                  selected={currentDrawer?.id === drawer.id}
                  onPress={() => {
                    moveAppToDrawer(packageName, drawer.id);
                    setMode('main');
                  }}
                />
              );
            })}
          </ScrollView>
        </View>
      )}
    </Sheet>
  );
}

function StylePreview({
  label,
  tileStyle: style,
  selected,
  onPress,
}: {
  label: string;
  tileStyle: TileStyle;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Pressable style={styles.styleOption} onPress={onPress}>
      <View
        style={[
          styles.preview,
          {
            backgroundColor: style === 'marker' ? colors.accent : style === 'highlight' ? colors.tileBright : colors.tile,
            borderColor: selected ? colors.text : 'transparent',
          },
        ]}
      >
      </View>
      <Text style={[styles.styleLabel, { color: selected ? colors.text : colors.textMuted, fontFamily: fonts.medium }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function ActionButton({
  icon,
  label,
  labelColor,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  labelColor?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Pressable style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]} onPress={onPress}>
      {icon}
      <Text style={[styles.actionLabel, { color: labelColor ?? colors.text, fontFamily: fonts.medium }]}>{label}</Text>
    </Pressable>
  );
}

function DrawerChoice({
  label,
  icon,
  selected,
  onPress,
}: {
  label: string;
  icon?: React.ReactNode;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.choice, pressed && { backgroundColor: colors.tilePressed }]}>
      <View style={styles.choiceIcon}>{icon}</View>
      <Text style={[styles.choiceLabel, { color: colors.text, fontFamily: fonts.regular }]} numberOfLines={1}>
        {label}
      </Text>
      <Radio selected={selected} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: 16,
    gap: 12,
  },
  styles: {
    flexDirection: 'row',
    gap: 10,
  },
  styleOption: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  preview: {
    width: '100%',
    aspectRatio: 0.8,
    borderRadius: 16,
    borderWidth: 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  styleLabel: {
    fontSize: 13,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    height: 54,
    borderRadius: 18,
  },
  rowLabel: {
    fontSize: 15,
  },
  rowValue: {
    flex: 1,
    fontSize: 15,
    textAlign: 'right',
  },
  actions: {
    flexDirection: 'row',
    borderRadius: 22,
    paddingVertical: 14,
  },
  action: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  actionLabel: {
    fontSize: 13,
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
  drawerList: {
    maxHeight: 380,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderRadius: 14,
  },
  choiceIcon: {
    width: 20,
    alignItems: 'center',
  },
  choiceLabel: {
    flex: 1,
    fontSize: 16,
  },
});
