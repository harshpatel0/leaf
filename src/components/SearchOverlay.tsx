import { Image } from 'expo-image';
import { CornerDownLeft, Plus, Search, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageId } from '@/consts/pages';
import { useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';
import { useRootStore, type RootCard, type WidgetType } from '@/data/rootStore';
import { useShortcutsStore } from '@/data/shortcutsStore';
import { useUiStore } from '@/data/uiStore';
import { useAppActions } from '@/hooks/useAppActions';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { usePageTextShadow } from '@/hooks/usePageTextShadow';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { useVisibleApps } from '@/hooks/useVisibleApps';
import { launchShortcut, type NativeShortcut } from '@/native/shortcuts';
import { parseCommand, type Command } from '@/root/commands';
import { cardTitle, WIDGET_ORDER, WIDGETS } from '@/root/registry';
import { Portal } from '@/ui/Portal';
import { haptics } from '@/utils/haptics';
import { PressableSurface, Surface, SurfaceFill } from '@/ui/Surface';

interface SearchOverlayProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Tapping the bar: full-screen search with the keyboard already up. Over a
 * frosted backdrop in Glass, a solid one in Classic. On Root it searches
 * widgets (cards there, and widgets to add); everywhere else, apps and their
 * shortcuts.
 */
export function SearchOverlay({ visible, onClose }: SearchOverlayProps) {
  if (!visible) return null;
  return (
    <Portal>
      <SearchScreen onClose={onClose} />
    </Portal>
  );
}

type WidgetResult = { kind: 'card'; card: RootCard } | { kind: 'add'; type: WidgetType };

function SearchScreen({ onClose }: { onClose: () => void }) {
  const mode = useUiStore((state) => (state.currentPage === PageId.Root ? 'widgets' : 'apps'));
  const surfaceStyle = useUiStore((state) => state.surfaceStyle);
  const colors = useColors();
  const fonts = useFontFamily();
  const inputRef = useRef<TextInput>(null);
  const [query, setQuery] = useState('');
  // On Root the search is also a command line ("weather perth", "timer 5m", "2*2"…).
  const command = useMemo(() => (mode === 'widgets' ? parseCommand(query) : null), [mode, query]);
  const runCommand = useCallback(() => {
    if (!command) return;
    haptics.confirm();
    void command.run();
    onClose();
  }, [command, onClose]);

  // Frosted backdrop in Glass reads as the page, so use on-page (white) text there.
  const frosted = surfaceStyle === 'glass';
  const ink = frosted ? colors.onPage : colors.text;
  const faint = frosted ? colors.onPageFaint : colors.textFaint;

  // Focus once the overlay is on screen, so the keyboard reliably pops up.
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  return (
    <View style={StyleSheet.absoluteFill}>
      {frosted ? <SurfaceFill material="card" /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.backgroundSolid }]} />}
      <SafeAreaView style={styles.fill} edges={['top']}>
        <View style={styles.bar}>
          <Surface material="inset" radius={24} style={styles.field}>
            <Search size={18} color={colors.textFaint} />
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={setQuery}
              placeholder={mode === 'widgets' ? 'Widgets, or a command — timer 5m' : 'Search apps'}
              placeholderTextColor={colors.textFaint}
              returnKeyType={command ? 'go' : 'search'}
              onSubmitEditing={runCommand}
              style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
            />
          </Surface>
          <Pressable onPress={onClose} hitSlop={12} style={styles.close}>
            <X size={22} color={ink} />
          </Pressable>
        </View>

        {mode === 'widgets' ? (
          <>
            {command ? <CommandRow command={command} onRun={runCommand} /> : null}
            <WidgetResults query={command ? '' : query} hideEmpty={!!command} onDone={onClose} ink={ink} faint={faint} />
          </>
        ) : (
          <AppResults query={query} onDone={onClose} ink={ink} faint={faint} />
        )}
      </SafeAreaView>
    </View>
  );
}

type AppResult = { kind: 'app'; app: InstalledApp } | { kind: 'shortcut'; shortcut: NativeShortcut; appLabel: string };

function AppResults({ query, onDone, ink, faint }: { query: string; onDone: () => void; ink: string; faint: string }) {
  const visibleApps = useVisibleApps();
  const allApps = useInstalledAppsStore((state) => state.apps);
  const searchHiddenApps = useUiStore((state) => state.searchHiddenApps);
  const searchHiddenShortcuts = useUiStore((state) => state.searchHiddenShortcuts);
  // Settings → Apps: hidden apps (and / or just their shortcuts) can still turn up here.
  const apps = searchHiddenApps ? allApps : visibleApps;
  const shortcutApps = searchHiddenApps || searchHiddenShortcuts ? allApps : visibleApps;
  const shortcuts = useShortcutsStore((state) => state.all);
  const fonts = useFontFamily();
  const shadow = usePageTextShadow();

  // Shortcuts are fetched when search opens (and cached for a couple of minutes).
  useEffect(() => {
    void useShortcutsStore.getState().refresh();
  }, []);

  const results = useMemo<AppResult[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    // Apps: prefix matches first, then anywhere in the name.
    const starts = apps.filter((app) => app.label.toLowerCase().startsWith(q));
    const contains = apps.filter((app) => !app.label.toLowerCase().startsWith(q) && app.label.toLowerCase().includes(q));
    const appHits: AppResult[] = [...starts, ...contains].slice(0, 16).map((app) => ({ kind: 'app', app }));

    // Shortcuts of visible apps whose label — or app name + label — matches ("chrome incog").
    const byPackage = new Map(shortcutApps.map((app) => [app.packageName, app.label]));
    const shortcutHits: AppResult[] = shortcuts
      .filter((shortcut) => byPackage.has(shortcut.packageName))
      .filter((shortcut) => {
        const label = (shortcut.longLabel || shortcut.shortLabel).toLowerCase();
        const appLabel = (byPackage.get(shortcut.packageName) ?? '').toLowerCase();
        return label.includes(q) || `${appLabel} ${label}`.includes(q);
      })
      .slice(0, 12)
      .map((shortcut) => ({ kind: 'shortcut', shortcut, appLabel: byPackage.get(shortcut.packageName) ?? '' }));

    return [...appHits, ...shortcutHits];
  }, [apps, shortcutApps, shortcuts, query]);

  if (query.trim() && results.length === 0) {
    return <Text style={[styles.empty, shadow, { color: faint, fontFamily: fonts.regular }]}>Nothing matches “{query.trim()}”</Text>;
  }

  return (
    <FlatList
      data={results}
      keyExtractor={(item) => (item.kind === 'app' ? item.app.packageName : `${item.shortcut.packageName}/${item.shortcut.id}`)}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.list}
      renderItem={({ item }) =>
        item.kind === 'app' ? (
          <AppRow app={item.app} onDone={onDone} ink={ink} />
        ) : (
          <ShortcutRow shortcut={item.shortcut} appLabel={item.appLabel} onDone={onDone} ink={ink} faint={faint} />
        )
      }
    />
  );
}

/** A shortcut result: its icon (or the app's), its label, and which app it's from. */
function ShortcutRow({
  shortcut,
  appLabel,
  onDone,
  ink,
  faint,
}: {
  shortcut: NativeShortcut;
  appLabel: string;
  onDone: () => void;
  ink: string;
  faint: string;
}) {
  const appIcon = useInstalledAppsStore((state) => state.apps.find((app) => app.packageName === shortcut.packageName)?.iconUri ?? null);
  const fonts = useFontFamily();
  const shadow = usePageTextShadow();
  const icon = shortcut.icon ?? appIcon;

  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={() => {
        void launchShortcut(shortcut.packageName, shortcut.id);
        onDone();
      }}
    >
      {icon ? <Image source={{ uri: icon }} style={styles.icon} contentFit="contain" transition={0} /> : <View style={styles.icon} />}
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, shadow, { color: ink, fontFamily: fonts.medium }]} numberOfLines={1}>
          {shortcut.longLabel || shortcut.shortLabel}
        </Text>
        <Text style={[styles.rowSub, shadow, { color: faint, fontFamily: fonts.regular }]} numberOfLines={1}>
          Shortcut · {appLabel}
        </Text>
      </View>
    </Pressable>
  );
}

function AppRow({ app, onDone, ink }: { app: InstalledApp; onDone: () => void; ink: string }) {
  const { launchApp } = useAppActions(app.packageName);
  const iconUri = useResolvedAppIcon(app.packageName, app.iconUri);
  const fonts = useFontFamily();
  const shadow = usePageTextShadow();

  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={() => {
        launchApp();
        onDone();
      }}
    >
      {iconUri ? <Image source={{ uri: iconUri }} style={styles.icon} contentFit="contain" transition={0} /> : <View style={styles.icon} />}
      <Text style={[styles.rowLabel, shadow, { color: ink, fontFamily: fonts.medium }]} numberOfLines={1}>
        {app.label}
      </Text>
    </Pressable>
  );
}

/** The command's answer / action, top and centre in the accent: tap (or Enter) runs it. */
function CommandRow({ command, onRun }: { command: Command; onRun: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const def = WIDGETS[command.type];
  return (
    <PressableSurface material="accent" radius={22} style={styles.command} onPress={onRun}>
      <def.Icon size={20} color={colors.accentInk} />
      <View style={styles.rowText}>
        <Text style={[styles.commandTitle, { color: colors.accentInk, fontFamily: fonts.bold }]} numberOfLines={2}>
          {command.title}
        </Text>
        <Text style={[styles.rowSub, { color: colors.accentInk, fontFamily: fonts.regular, opacity: 0.75 }]} numberOfLines={1}>
          {command.sub}
        </Text>
      </View>
      <CornerDownLeft size={18} color={colors.accentInk} />
    </PressableSurface>
  );
}

function WidgetResults({
  query,
  hideEmpty,
  onDone,
  ink,
  faint,
}: {
  query: string;
  hideEmpty?: boolean;
  onDone: () => void;
  ink: string;
  faint: string;
}) {
  const cards = useRootStore((state) => state.cards);
  const colors = useColors();
  const fonts = useFontFamily();
  const shadow = usePageTextShadow();

  const results = useMemo<WidgetResult[]>(() => {
    const q = query.trim().toLowerCase();
    const matches = (text: string) => !q || text.toLowerCase().includes(q);
    const onRoot: WidgetResult[] = cards
      .filter((card) => {
        const def = WIDGETS[card.type];
        return matches(`${cardTitle(card)} ${def.name} ${def.summary(card)}`);
      })
      .map((card) => ({ kind: 'card', card }));
    const toAdd: WidgetResult[] = WIDGET_ORDER.filter((type) => matches(WIDGETS[type].name)).map((type) => ({ kind: 'add', type }));
    return [...onRoot, ...toAdd];
  }, [cards, query]);

  const open = (result: WidgetResult) => {
    const store = useRootStore.getState();
    if (result.kind === 'card') {
      store.setCollapsed(result.card.id, false);
      store.setFocusCard(result.card.id);
    } else {
      store.addCard(result.type);
    }
    onDone();
  };

  if (hideEmpty) return null;
  if (results.length === 0) {
    return <Text style={[styles.empty, shadow, { color: faint, fontFamily: fonts.regular }]}>No widgets match “{query.trim()}”</Text>;
  }

  return (
    <FlatList
      data={results}
      keyExtractor={(result) => (result.kind === 'card' ? result.card.id : `add:${result.type}`)}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.list}
      renderItem={({ item }) => {
        const def = WIDGETS[item.kind === 'card' ? item.card.type : item.type];
        return (
          <Pressable style={({ pressed }) => [styles.row, pressed && styles.pressed]} onPress={() => open(item)}>
            <Surface material="inset" radius={18} style={styles.widgetIcon}>
              <def.Icon size={18} color={colors.text} />
            </Surface>
            <View style={styles.rowText}>
              <Text style={[styles.rowLabel, shadow, { color: ink, fontFamily: fonts.medium }]} numberOfLines={1}>
                {item.kind === 'card' ? cardTitle(item.card) : `Add ${def.name}`}
              </Text>
              <Text style={[styles.rowSub, shadow, { color: faint, fontFamily: fonts.regular }]} numberOfLines={1}>
                {item.kind === 'card' ? `On Root · ${def.summary(item.card)}` : 'New widget on Root'}
              </Text>
            </View>
            {item.kind === 'add' ? <Plus size={18} color={faint} /> : null}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  command: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 4,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  commandTitle: {
    fontSize: 17,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    paddingHorizontal: 18,
  },
  input: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 0,
  },
  close: {
    padding: 4,
  },
  list: {
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 24,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 8,
    paddingVertical: 9,
    borderRadius: 16,
  },
  pressed: {
    opacity: 0.6,
  },
  icon: {
    width: 38,
    height: 38,
  },
  widgetIcon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    flexShrink: 1,
    fontSize: 16,
  },
  rowSub: {
    fontSize: 12,
  },
  empty: {
    fontSize: 14,
    textAlign: 'center',
    paddingTop: 32,
  },
});
