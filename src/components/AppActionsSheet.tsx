import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FolderOpen,
  FolderPlus,
  Info,
  Pin,
  PinOff,
  RectangleHorizontal,
  Square,
  Trash2,
} from 'lucide-react-native';
import * as Application from 'expo-application';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppShortcuts } from '@/components/AppShortcuts';
import { IconBrowser } from '@/components/IconBrowser';
import { DRAWER_ICONS } from '@/consts/drawerIcons';
import { useAppOverridesStore } from '@/data/appOverridesStore';
import type { SheetApp } from '@/data/appSheetStore';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { folderOf, shortcutKey, usePinnedStore, type PinnedFolder, type ShortcutRef } from '@/data/pinnedStore';
import { placeShortcut, removeShortcutTile } from '@/data/shortcutTiles';
import { DEFAULT_TILE_SETTINGS, findDrawerOf, useTilesStore, type TileStyle } from '@/data/tilesStore';
import { useDragStore } from '@/drag/dragStore';
import { useAppActions } from '@/hooks/useAppActions';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { listIconPacks, resolveIconPackIcons, type IconPackSummary } from '@/native/iconpack';
import { Radio, Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

interface AppActionsSheetProps {
  app: SheetApp | null;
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
  const [mode, setMode] = useState<'main' | 'drawer' | 'folder' | 'custom'>('main');
  useEffect(() => {
    if (app) {
      setShown(app);
      setMode('main');
    }
  }, [app]);

  // A shortcut being dragged out of here: its row must outlive the sheet closing, or the drag ends with it.
  const draggingOut = useDragStore((state) => state.drag?.source.kind === 'list');

  const packageName = shown?.packageName ?? '';
  // A shortcut tile's sheet: the same look / drawer / folder settings, keyed by the shortcut.
  const shortcutRef: ShortcutRef | null = shown?.shortcut
    ? { packageName, shortcutId: shown.shortcut.shortcutId, label: shown.label, iconUri: shown.shortcut.iconUri }
    : null;
  const key = shortcutRef ? shortcutKey(packageName, shortcutRef.shortcutId) : packageName;
  const appLabel = useInstalledAppsStore((state) => state.apps.find((a) => a.packageName === packageName)?.label);
  // System apps can't be uninstalled (and a launcher can't disable them): no Delete for those.
  const isSystemApp = useInstalledAppsStore((state) => state.apps.find((a) => a.packageName === packageName)?.isSystem === true);
  // A web app (PWA) is only taken off Leaf: the browser keeps the site.
  const isWebApp = useInstalledAppsStore((state) => state.apps.find((a) => a.packageName === packageName)?.webApp !== undefined);
  const actions = useAppActions(packageName);
  const settings = useTilesStore((state) => state.tileSettings[key] ?? DEFAULT_TILE_SETTINGS);
  const drawers = useTilesStore((state) => state.drawers);
  const { setTileStyle, setTileWide, moveAppToDrawer } = useTilesStore.getState();
  const currentDrawer = findDrawerOf(drawers, key);
  const pinnedItems = usePinnedStore((state) => state.items);
  const folders = pinnedItems.filter((item): item is PinnedFolder => item.kind === 'folder');
  const currentFolder = folderOf(pinnedItems, key);
  const moveToDrawer = (drawerId: string | null) => {
    // "None" when it's in no drawer already: leave it where it is (in a folder, say).
    if (!drawerId && !currentDrawer && currentFolder) return;
    if (shortcutRef) placeShortcut(shortcutRef, drawerId ? { kind: 'drawer', drawerId } : { kind: 'shelf' });
    else moveAppToDrawer(packageName, drawerId);
  };
  const colors = useColors();
  const fonts = useFontFamily();

  const run = (action: () => void) => {
    action();
    onClose();
  };

  return (
    <Sheet visible={app !== null} onClose={onClose} keepMounted={draggingOut} title={shortcutRef ? `${shown?.label}${GAP}${appLabel ?? 'Shortcut'}` : (appLabel ?? shown?.label)}>
      {mode === 'main' ? (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
          <View style={styles.styles}>
            {STYLE_OPTIONS.map((option) => (
              <StylePreview
                key={option.value}
                label={option.label}
                tileStyle={option.value}
                selected={settings.style === option.value}
                onPress={() => setTileStyle(key, option.value)}
              />
            ))}
            {/* Wide shows the app's shortcut chips - not a thing for a shortcut tile. */}
            {shortcutRef ? null : (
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
            )}
          </View>

          {/* Your own name and icon for the app (not for a shortcut tile - those are the app's own). */}
          {shortcutRef ? null : (
            <PressableSurface material="inset" radius={18} onPress={() => setMode('custom')} style={styles.row}>
              <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]}>Name & icon</Text>
              <Text style={[styles.rowValue, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
                {appLabel ?? shown?.label}
              </Text>
              <ChevronRight size={18} color={colors.textFaint} />
            </PressableSurface>
          )}

          <PressableSurface material="inset" radius={18} onPress={() => setMode('drawer')} style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]}>Drawer</Text>
            <Text style={[styles.rowValue, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
              {currentDrawer?.name ?? 'None'}
            </Text>
            <ChevronRight size={18} color={colors.textFaint} />
          </PressableSurface>

          {/* Folders live on the bottom shelf: picking one pins the app into it. */}
          <PressableSurface material="inset" radius={18} onPress={() => setMode('folder')} style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]}>Folder</Text>
            <Text style={[styles.rowValue, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
              {currentFolder?.name ?? 'None'}
            </Text>
            <ChevronRight size={18} color={colors.textFaint} />
          </PressableSurface>

          {shortcutRef ? (
            // A shortcut tile: unpin it, or open the app it comes from's info.
            <Surface material="inset" radius={22} style={styles.actions}>
              <ActionButton
                icon={<PinOff size={20} color={colors.text} />}
                label="Unpin"
                onPress={() => run(() => removeShortcutTile(shortcutRef))}
              />
              <ActionButton icon={<Info size={20} color={colors.text} />} label="Info" onPress={() => run(actions.openAppDetails)} />
            </Surface>
          ) : (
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
            {/* Leaf's own entry (its settings) is never offered for uninstalling. */}
            {packageName === Application.applicationId || isSystemApp ? null : (
              <ActionButton
                icon={<Trash2 size={20} color={colors.danger} />}
                label={isWebApp ? 'Remove' : 'Delete'}
                labelColor={colors.danger}
                onPress={() => run(actions.uninstallApp)}
              />
            )}
          </Surface>
          )}

          {/* All of the app's shortcuts, beneath its settings. */}
          {shortcutRef ? null : <AppShortcuts packageName={packageName} onLaunched={onClose} />}
        </ScrollView>
      ) : mode === 'custom' ? (
        <CustomiseView packageName={packageName} onBack={() => setMode('main')} />
      ) : mode === 'folder' ? (
        <View style={styles.body}>
          <Pressable onPress={() => setMode('main')} style={styles.back} hitSlop={8}>
            <ChevronLeft size={18} color={colors.textMuted} />
            <Text style={[styles.backLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Folder on the shelf</Text>
          </Pressable>
          <ScrollView style={styles.drawerList}>
            <DrawerChoice
              label={actions.isPinned ? 'None - on the shelf by itself' : 'None'}
              selected={!currentFolder}
              onPress={() => {
                // A shortcut in a drawer is in no folder already: it stays in its drawer.
                if (shortcutRef) {
                  if (!currentDrawer) placeShortcut(shortcutRef, { kind: 'shelf' });
                } else if (currentFolder) usePinnedStore.getState().removeFromFolder(currentFolder.id, packageName);
                setMode('main');
              }}
            />
            {folders.map((folder) => (
              <DrawerChoice
                key={folder.id}
                label={`${folder.name}${GAP}${folder.packageNames.length}`}
                icon={<FolderOpen size={18} color={colors.textMuted} />}
                selected={currentFolder?.id === folder.id}
                onPress={() => {
                  if (shortcutRef) placeShortcut(shortcutRef, { kind: 'folder', folderId: folder.id });
                  else usePinnedStore.getState().addToFolder(folder.id, packageName);
                  setMode('main');
                }}
              />
            ))}
            <DrawerChoice
              label="New folder"
              icon={<FolderPlus size={18} color={colors.accent} />}
              selected={false}
              onPress={() => {
                if (shortcutRef) placeShortcut(shortcutRef, { kind: 'newFolder' });
                else usePinnedStore.getState().createFolder(packageName);
                setMode('main');
              }}
            />
          </ScrollView>
        </View>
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
                moveToDrawer(null);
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
                    moveToDrawer(drawer.id);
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

/** Give an app your own name and icon. Both are undone here too. */
function CustomiseView({ packageName, onBack }: { packageName: string; onBack: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const app = useInstalledAppsStore((state) => state.apps.find((a) => a.packageName === packageName));
  const override = useAppOverridesStore((state) => state.overrides[packageName]);
  const iconUri = useResolvedAppIcon(packageName, app?.iconUri ?? null);
  const systemLabel = app?.systemLabel ?? app?.label ?? '';
  const [name, setName] = useState(override?.label ?? systemLabel);
  const changed = name.trim() !== (override?.label ?? systemLabel);
  const [browsing, setBrowsing] = useState(false);

  // What each installed icon pack has for this app (the packs that don't cover it are left out).
  const [packIcons, setPackIcons] = useState<{ pack: IconPackSummary; uri: string }[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const target = [{ packageName, activityName: app?.activityName ?? null }];
    listIconPacks()
      .then((packs) =>
        Promise.all(
          packs.map(async (pack) => {
            const uri = (await resolveIconPackIcons(pack.packageName, target).catch(() => ({} as Record<string, string>)))[packageName];
            return uri ? { pack, uri } : null;
          }),
        ),
      )
      .then((found) => {
        if (!cancelled) setPackIcons(found.filter((item): item is { pack: IconPackSummary; uri: string } => item !== null));
      })
      .catch(() => {
        if (!cancelled) setPackIcons([]);
      });
    return () => {
      cancelled = true;
    };
    // The app's own icon entry doesn't change while this is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packageName]);

  const saveName = () => {
    const trimmed = name.trim();
    // Typing the system's own name back is the same as no rename.
    useAppOverridesStore.getState().setLabel(packageName, trimmed === systemLabel ? null : trimmed);
  };

  if (browsing) {
    return (
      <IconBrowser
        onBack={() => setBrowsing(false)}
        onPick={(uri) => {
          haptics.step();
          useAppOverridesStore.getState().setIconFromFile(packageName, uri);
          setBrowsing(false);
        }}
      />
    );
  }

  return (
    <View style={styles.body}>
      <Pressable onPress={onBack} style={styles.back} hitSlop={8}>
        <ChevronLeft size={18} color={colors.textMuted} />
        <Text style={[styles.backLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Name & icon</Text>
      </Pressable>

      <View style={styles.custom}>
        <Surface material="inset" radius={20} style={styles.customIcon}>
          {iconUri ? <Image source={{ uri: iconUri }} style={styles.customIconImage} contentFit="contain" transition={0} /> : null}
        </Surface>
        <View style={styles.customButtons}>
          <PressableSurface
            material="inset"
            radius={16}
            style={styles.smallButton}
            onPress={() => void useAppOverridesStore.getState().pickIcon(packageName)}
          >
            <Text style={[styles.smallLabel, { color: colors.text, fontFamily: fonts.medium }]}>From your gallery</Text>
          </PressableSurface>
          <PressableSurface material="inset" radius={16} style={styles.smallButton} onPress={() => setBrowsing(true)}>
            <Text style={[styles.smallLabel, { color: colors.text, fontFamily: fonts.medium }]}>Browse icon packs</Text>
          </PressableSurface>
          {override?.iconUri ? (
            <PressableSurface
              material="inset"
              radius={16}
              style={styles.smallButton}
              onPress={() => useAppOverridesStore.getState().clearIcon(packageName)}
            >
              <Text style={[styles.smallLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Use the original icon</Text>
            </PressableSurface>
          ) : null}
        </View>
      </View>

      {packIcons && packIcons.length > 0 ? (
        <View style={styles.packs}>
          <Text style={[styles.packCaption, { color: colors.textFaint, fontFamily: fonts.bold }]}>FROM AN ICON PACK</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.packRow}>
            {packIcons.map(({ pack, uri }) => (
              <Pressable
                key={pack.packageName}
                style={styles.packOption}
                onPress={() => {
                  haptics.step();
                  useAppOverridesStore.getState().setIconFromFile(packageName, uri);
                }}
              >
                <Surface material="inset" radius={16} style={styles.packIcon}>
                  <Image source={{ uri }} style={styles.packIconImage} contentFit="contain" transition={0} />
                </Surface>
                <Text style={[styles.packName, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={1}>
                  {pack.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <Surface material="inset" radius={18} style={styles.nameField}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={systemLabel}
          placeholderTextColor={colors.textFaint}
          returnKeyType="done"
          onSubmitEditing={saveName}
          maxLength={40}
          style={[styles.nameInput, { color: colors.text, fontFamily: fonts.regular }]}
        />
      </Surface>
      <View style={styles.customButtons}>
        <PressableSurface
          material={changed ? 'accent' : 'inset'}
          radius={16}
          style={styles.smallButton}
          onPress={changed ? saveName : undefined}
        >
          <Text style={[styles.smallLabel, { color: changed ? colors.accentInk : colors.textFaint, fontFamily: fonts.medium }]}>
            Save name
          </Text>
        </PressableSurface>
        {override?.label ? (
          <PressableSurface
            material="inset"
            radius={16}
            style={styles.smallButton}
            onPress={() => {
              useAppOverridesStore.getState().setLabel(packageName, null);
              setName(systemLabel);
            }}
          >
            <Text style={[styles.smallLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Use “{systemLabel}”</Text>
          </PressableSurface>
        ) : null}
      </View>
    </View>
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
  custom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  customIcon: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customIconImage: {
    width: 56,
    height: 56,
  },
  customButtons: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  smallButton: {
    paddingHorizontal: 16,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallLabel: {
    fontSize: 14,
  },
  packs: {
    gap: 8,
  },
  packCaption: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
  packRow: {
    gap: 12,
  },
  packOption: {
    width: 64,
    alignItems: 'center',
    gap: 4,
  },
  packIcon: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  packIconImage: {
    width: 44,
    height: 44,
  },
  packName: {
    fontSize: 11,
  },
  nameField: {
    height: 54,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  nameInput: {
    fontSize: 16,
    paddingVertical: 0,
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
