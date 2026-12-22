import { ArrowDown, ArrowUp, ChevronRight, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { DEFAULT_DRAWER_ICON, DRAWER_ICON_ORDER, DRAWER_ICONS, type DrawerIconKey } from '@/consts/drawerIcons';
import { useTilesSheetStore } from '@/data/tilesSheetStore';
import { useTilesStore } from '@/data/tilesStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface } from '@/ui/Surface';
import { createStyles } from '@/ui/styles';

/**
 * Create or edit a drawer: name, glyph, its apps, order, delete. Edits save
 * when the sheet closes, however it's closed. Creating goes straight on to
 * picking the new drawer's apps.
 */
export function DrawerEditorSheet() {
  const editor = useTilesSheetStore((state) => state.editor);
  const closeEditor = useTilesSheetStore((state) => state.closeEditor);
  const openPicker = useTilesSheetStore((state) => state.openPicker);
  const drawerId = editor?.drawerId ?? null;
  const isNew = editor !== null && drawerId === null;
  const drawer = useTilesStore((state) => state.drawers.find((d) => d.id === drawerId));
  const drawerIndex = useTilesStore((state) => state.drawers.findIndex((d) => d.id === drawerId));
  const drawerCount = useTilesStore((state) => state.drawers.length);
  const { createDrawer, renameDrawer, setDrawerIcon, deleteDrawer, moveDrawer, toggleDrawer } = useTilesStore.getState();

  const colors = useColors();
  const fonts = useFontFamily();
  const [name, setName] = useState('');
  const [iconKey, setIconKey] = useState<DrawerIconKey>(DEFAULT_DRAWER_ICON);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Reset the form each time the sheet opens.
  useEffect(() => {
    if (!editor) return;
    setName(drawer?.name ?? '');
    setIconKey(drawer?.iconKey ?? DEFAULT_DRAWER_ICON);
    setConfirmDelete(false);
    // Only on open - not while the drawer itself changes underneath (e.g. reorder).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  const saveEdits = () => {
    if (!drawer) return;
    const trimmed = name.trim();
    if (trimmed && trimmed !== drawer.name) renameDrawer(drawer.id, trimmed);
    if (iconKey !== drawer.iconKey) setDrawerIcon(drawer.id, iconKey);
  };

  const close = () => {
    if (!isNew) saveEdits();
    closeEditor();
  };

  const create = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const id = createDrawer(trimmed, iconKey);
    toggleDrawer(id);
    openPicker(id);
  };

  const editApps = () => {
    if (!drawer) return;
    saveEdits();
    openPicker(drawer.id);
  };

  const remove = () => {
    if (!drawer) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    deleteDrawer(drawer.id);
    closeEditor();
  };

  return (
    <Sheet visible={editor !== null} onClose={close} title={isNew ? 'New drawer' : 'Edit drawer'}>
      <View style={styles.body}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Drawer name"
          placeholderTextColor={colors.textFaint}
          autoFocus={isNew}
          returnKeyType="done"
          onSubmitEditing={isNew ? create : undefined}
          style={[styles.nameInput, { color: colors.text, borderColor: colors.borderStrong, fontFamily: fonts.heavy }]}
        />

        <View style={styles.glyphs}>
          {DRAWER_ICON_ORDER.map((key) => {
            const Glyph = DRAWER_ICONS[key];
            const selected = key === iconKey;
            return (
              <PressableSurface
                key={key}
                material={selected ? 'accent' : 'inset'}
                radius={20}
                onPress={() => setIconKey(key)}
                style={styles.glyph}
              >
                <Glyph size={18} color={selected ? colors.accentInk : colors.text} />
              </PressableSurface>
            );
          })}
        </View>

        {drawer ? (
          <>
            <PressableSurface material="inset" radius={18} onPress={editApps} style={styles.row}>
              <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]}>Apps</Text>
              <Text style={[styles.rowValue, { color: colors.textFaint, fontFamily: fonts.regular }]}>
                {drawer.packageNames.length}
              </Text>
              <ChevronRight size={18} color={colors.textFaint} />
            </PressableSurface>

            <View style={styles.pair}>
              <SmallButton
                label="Move up"
                icon={<ArrowUp size={16} color={colors.text} />}
                disabled={drawerIndex <= 0}
                onPress={() => moveDrawer(drawer.id, -1)}
              />
              <SmallButton
                label="Move down"
                icon={<ArrowDown size={16} color={colors.text} />}
                disabled={drawerIndex >= drawerCount - 1}
                onPress={() => moveDrawer(drawer.id, 1)}
              />
            </View>

            <PressableSurface material="inset" radius={18} onPress={remove} style={styles.row}>
              <Trash2 size={18} color={colors.danger} />
              <Text style={[styles.rowLabel, { color: colors.danger, fontFamily: fonts.medium }]}>
                {confirmDelete ? 'Tap again to delete' : 'Delete drawer'}
              </Text>
            </PressableSurface>
          </>
        ) : null}

        <Pressable
          onPress={isNew ? create : close}
          style={({ pressed }) => [
            styles.primary,
            { backgroundColor: colors.text, opacity: isNew && !name.trim() ? 0.4 : pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={[styles.primaryLabel, { color: colors.backgroundSolid, fontFamily: fonts.semibold }]}>
            {isNew ? 'Create and add apps' : 'Close and save changes'}
          </Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

function SmallButton({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: React.ReactNode;
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <PressableSurface
      material="inset"
      radius={18}
      disabled={disabled}
      onPress={onPress}
      style={[styles.small, disabled && styles.disabled]}
    >
      {icon}
      <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]}>{label}</Text>
    </PressableSurface>
  );
}

const styles = createStyles({
  body: {
    paddingHorizontal: 20,
    gap: 12,
  },
  nameInput: {
    fontSize: 28,
    borderBottomWidth: 1,
    paddingVertical: 6,
    marginBottom: 4,
  },
  glyphs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 4,
  },
  glyph: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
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
    flex: 1,
    fontSize: 15,
  },
  rowValue: {
    fontSize: 15,
  },
  pair: {
    flexDirection: 'row',
    gap: 12,
  },
  disabled: {
    opacity: 0.35,
  },
  small: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    height: 54,
    borderRadius: 18,
  },
  primary: {
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  primaryLabel: {
    fontSize: 16,
  },
});
