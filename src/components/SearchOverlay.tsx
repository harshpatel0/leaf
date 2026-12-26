import { Image } from 'expo-image';
import { CornerDownLeft, Download, Plus, Search, Sparkles } from 'lucide-react-native';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAssistantSheet, useAssistantStore } from '@/assistant/store';
import { PageId } from '@/consts/pages';
import { useAppSheetStore } from '@/data/appSheetStore';
import { useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';
import { useRootStore, type RootCard, type WidgetType } from '@/data/rootStore';
import { useShortcutsStore } from '@/data/shortcutsStore';
import { useUiStore } from '@/data/uiStore';
import { useAppActions } from '@/hooks/useAppActions';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { useVisibleApps } from '@/hooks/useVisibleApps';
import { launchShortcut, type NativeShortcut } from '@/native/shortcuts';
import { parseCommand, type Command } from '@/root/commands';
import { cardTitle, useEnabledWidgets, WIDGETS } from '@/root/registry';
import { Appear } from '@/ui/micro';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';
import { CommandFailed } from '@/utils/offline';

interface SearchOverlayProps {
  visible: boolean;
  onClose: () => void;
}

/** The bottom bar's shape and spot - the search field starts exactly there (see BottomBar). */
export const SEARCH_BAR = { height: 54, side: 14, bottomGap: 10 } as const;

/**
 * Tapping the bar: search in a bottom sheet, keyboard already up. The query
 * sits at the bottom, right above the keyboard, with results stacked above it
 * - the best match nearest your thumb. On Root it searches widgets (cards
 * there, and widgets to add); everywhere else, apps and their shortcuts.
 *
 * The search field is a copy of the bar: it opens exactly where the bar is, opaque so nothing of the
 * real bar shows through, and rides up with the keyboard; closing drops the keyboard, so it rides back
 * down over the bar. The real bar itself is never hidden or animated - it is simply underneath.
 */
export function SearchOverlay({ visible, onClose }: SearchOverlayProps) {
  const close = useCallback(() => {
    Keyboard.dismiss();
    onClose();
  }, [onClose]);
  return (
    <Sheet visible={visible} onClose={close} rise bottomGap={SEARCH_BAR.bottomGap}>
      <SearchScreen onClose={close} />
    </Sheet>
  );
}

/** Close search and put what was typed to Leaf Assistant. */
function askLeaf(query: string, close: () => void) {
  haptics.step();
  close();
  useAssistantSheet.getState().show(query);
}

type WidgetResult = { kind: 'card'; card: RootCard } | { kind: 'add'; type: WidgetType };

function SearchScreen({ onClose }: { onClose: () => void }) {
  const mode = useUiStore((state) => (state.nearPage === PageId.Root ? 'widgets' : 'apps'));
  const colors = useColors();
  const fonts = useFontFamily();
  const inputRef = useRef<TextInput>(null);
  const [query, setQuery] = useState('');
  const assistantOn = useAssistantStore((state) => state.enabled);
  // On Root the search is also a command line ("weather perth", "timer 5m", "2*2"…).
  // Worked out just behind the typing, so letters land at once however long the answer takes.
  const settled = useDeferredValue(query);
  const command = useMemo(() => (mode === 'widgets' ? parseCommand(settled) : null), [mode, settled]);
  // What's typed that no app matches: Enter then asks Leaf, the first thing offered for it.
  const noMatch = useRef<string | null>(null);
  const setNoMatch = useCallback((text: string | null) => {
    noMatch.current = text;
  }, []);
  const runCommand = useCallback(() => {
    if (mode === 'apps' && assistantOn && noMatch.current && query.trim().startsWith(noMatch.current)) {
      askLeaf(query.trim(), onClose);
      return;
    }
    // Enter can beat the deferred answer: run what's typed now, not what was typed a moment ago.
    const latest = settled === query ? command : mode === 'widgets' ? parseCommand(query) : null;
    if (!latest) return;
    haptics.success();
    // Search closes as it runs, so what went wrong is said over whatever's there.
    void Promise.resolve(latest.run()).catch((e: unknown) => toast(e instanceof CommandFailed ? e.message : 'That didn’t work'));
    onClose();
  }, [command, onClose, settled, query, mode, assistantOn]);

  // Focus once the sheet is on screen, so the keyboard reliably pops up.
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, []);

  // Top to bottom: results (best at the bottom), a command's answer, then the query.
  return (
    <View style={styles.body}>
      {mode === 'widgets' ? (
        <WidgetResults query={command ? '' : settled} hideEmpty={!!command} onDone={onClose} />
      ) : (
        <AppResults query={settled} onDone={onClose} onNoMatch={setNoMatch} />
      )}
      {command ? (
        <Appear>
          <CommandRow command={command} onRun={runCommand} />
        </Appear>
      ) : null}
      {/* Opaque (the sheet material), so the bar underneath doesn't show through the copy. */}
      <Surface material="sheet" radius={SEARCH_BAR.height / 2} style={styles.field}>
        <Search size={18} color={colors.textFaint} />
        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={setQuery}
          placeholder={mode === 'widgets' ? 'Widgets, or a command - timer 5m' : 'Search apps'}
          placeholderTextColor={colors.textFaint}
          returnKeyType={command ? 'go' : 'search'}
          onSubmitEditing={runCommand}
          style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
        />
        {assistantOn ? (
          // Leaf Assistant, with what's typed so far - on Root's search and on Tiles' / the drawer's app search alike.
          <Pressable
            hitSlop={12}
            onPress={() => askLeaf(query, onClose)}
          >
            <Sparkles size={18} color={colors.accent} />
          </Pressable>
        ) : null}
      </Surface>
    </View>
  );
}

type AppResult = { kind: 'app'; app: InstalledApp } | { kind: 'shortcut'; shortcut: NativeShortcut; appLabel: string };

function AppResults({ query, onDone, onNoMatch }: { query: string; onDone: () => void; onNoMatch: (text: string | null) => void }) {
  const visibleApps = useVisibleApps();
  const allApps = useInstalledAppsStore((state) => state.apps);
  const searchHiddenApps = useUiStore((state) => state.searchHiddenApps);
  const searchHiddenShortcuts = useUiStore((state) => state.searchHiddenShortcuts);
  // Settings → Apps: hidden apps (and / or just their shortcuts) can still turn up here.
  const apps = searchHiddenApps ? allApps : visibleApps;
  const shortcutApps = searchHiddenApps || searchHiddenShortcuts ? allApps : visibleApps;
  const shortcuts = useShortcutsStore((state) => state.all);

  // Shortcuts are fetched when search opens (and cached for a couple of minutes).
  useEffect(() => {
    void useShortcutsStore.getState().refresh();
  }, []);

  // Lower-cased once when search opens, not for every app and shortcut on every letter.
  const appIndex = useMemo(() => apps.map((app) => ({ label: app.label.toLowerCase(), hit: { kind: 'app', app } as const })), [apps]);
  const shortcutIndex = useMemo(() => {
    const byPackage = new Map(shortcutApps.map((app) => [app.packageName, app.label]));
    return shortcuts.flatMap((shortcut) => {
      const appLabel = byPackage.get(shortcut.packageName);
      if (appLabel === undefined) return [];
      const label = (shortcut.longLabel || shortcut.shortLabel).toLowerCase();
      return [{ full: `${appLabel.toLowerCase()} ${label}`, hit: { kind: 'shortcut', shortcut, appLabel } as const }];
    });
  }, [shortcuts, shortcutApps]);

  const results = useMemo<AppResult[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    // Apps: prefix matches first, then anywhere in the name.
    const starts: AppResult[] = [];
    const contains: AppResult[] = [];
    for (const { label, hit } of appIndex) {
      if (label.startsWith(q)) starts.push(hit);
      else if (label.includes(q)) contains.push(hit);
    }
    const appHits = [...starts, ...contains].slice(0, 16);

    // Shortcuts of visible apps whose label - or app name + label - matches ("chrome incog").
    const shortcutHits: AppResult[] = shortcutIndex
      .filter(({ full }) => full.includes(q))
      .slice(0, 12)
      .map(({ hit }) => hit);

    return [...appHits, ...shortcutHits];
  }, [appIndex, shortcutIndex, query]);

  const none = query.trim() && results.length === 0 ? query.trim() : null;
  useEffect(() => {
    onNoMatch(none);
    return () => onNoMatch(null);
  }, [none, onNoMatch]);

  if (none) {
    return <NoMatch query={none} onDone={onDone} />;
  }

  return (
    <FlatList
      data={results}
      keyExtractor={(item) => (item.kind === 'app' ? item.app.packageName : `${item.shortcut.packageName}/${item.shortcut.id}`)}
      // Best match at the bottom, next to the query.
      inverted
      style={styles.results}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.list}
      renderItem={({ item }) =>
        item.kind === 'app' ? (
          <AppRow app={item.app} onDone={onDone} />
        ) : (
          <ShortcutRow shortcut={item.shortcut} appLabel={item.appLabel} onDone={onDone} />
        )
      }
    />
  );
}

/** Nothing installed matches: ask Leaf, or look for the app on the Play Store. */
function NoMatch({ query, onDone }: { query: string; onDone: () => void }) {
  const assistantOn = useAssistantStore((state) => state.enabled);
  const colors = useColors();
  const fonts = useFontFamily();
  const row = (Icon: typeof Search, title: string, sub: string, onPress: () => void) => (
    <Pressable style={({ pressed }) => [styles.row, pressed && styles.pressed]} onPress={onPress}>
      <Surface material="inset" radius={18} style={styles.widgetIcon}>
        <Icon size={18} color={colors.accent} />
      </Surface>
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.rowSub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
          {sub}
        </Text>
      </View>
    </Pressable>
  );
  return (
    <View>
      <Text style={[styles.empty, { color: colors.textFaint, fontFamily: fonts.regular }]}>Nothing matches “{query}”</Text>
      {assistantOn
        ? row(Sparkles, 'Ask Leaf', `Ask Leaf Assistant about “${query}”`, () => askLeaf(query, onDone))
        : null}
      {row(Download, 'Find it on the Play Store', `Search for “${query}” to download`, () => {
        haptics.step();
        onDone();
        const q = encodeURIComponent(query);
        void Linking.openURL(`market://search?q=${q}&c=apps`).catch(() => Linking.openURL(`https://play.google.com/store/search?q=${q}&c=apps`));
      })}
    </View>
  );
}

/** A shortcut result: its icon (or the app's), its label, and which app it's from. */
const ShortcutRow = memo(function ShortcutRow({
  shortcut,
  appLabel,
  onDone,
}: {
  shortcut: NativeShortcut;
  appLabel: string;
  onDone: () => void;
}) {
  const appIcon = useInstalledAppsStore((state) => state.apps.find((app) => app.packageName === shortcut.packageName)?.iconUri ?? null);
  const fonts = useFontFamily();
  const colors = useColors();
  const icon = shortcut.icon ?? appIcon;

  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={() => {
        void launchShortcut(shortcut.packageName, shortcut.id);
        onDone();
      }}
      // Hold: the same sheet as holding its tile.
      onLongPress={() => {
        haptics.step();
        onDone();
        useAppSheetStore.getState().open({
          packageName: shortcut.packageName,
          label: shortcut.longLabel || shortcut.shortLabel,
          shortcut: { shortcutId: shortcut.id, iconUri: icon ?? null },
        });
      }}
      delayLongPress={350}
    >
      {icon ? <Image source={{ uri: icon }} style={styles.icon} contentFit="contain" transition={0} /> : <View style={styles.icon} />}
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
          {shortcut.longLabel || shortcut.shortLabel}
        </Text>
        <Text style={[styles.rowSub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
          Shortcut in {appLabel}
        </Text>
      </View>
    </Pressable>
  );
});

const AppRow = memo(function AppRow({ app, onDone }: { app: InstalledApp; onDone: () => void }) {
  const { launchApp } = useAppActions(app.packageName);
  const iconUri = useResolvedAppIcon(app.packageName, app.iconUri);
  const fonts = useFontFamily();
  const colors = useColors();

  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={() => {
        launchApp();
        onDone();
      }}
      // Hold: the same sheet as holding its tile.
      onLongPress={() => {
        haptics.step();
        onDone();
        useAppSheetStore.getState().open({ packageName: app.packageName, label: app.label });
      }}
      delayLongPress={350}
    >
      {iconUri ? <Image source={{ uri: iconUri }} style={styles.icon} contentFit="contain" transition={0} /> : <View style={styles.icon} />}
      <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
        {app.label}
      </Text>
    </Pressable>
  );
});

/** The command's answer / action, top and centre in the accent: tap (or Enter) runs it. */
function CommandRow({ command, onRun }: { command: Command; onRun: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const Icon = command.assistant?.icon ?? WIDGETS[command.type].Icon;
  return (
    <PressableSurface material="accent" radius={22} style={styles.command} onPress={onRun}>
      <Icon size={20} color={colors.accentInk} />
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
}: {
  query: string;
  hideEmpty?: boolean;
  onDone: () => void;
}) {
  const allCards = useRootStore((state) => state.cards);
  const disabledWidgets = useRootStore((state) => state.disabledWidgets);
  const enabledWidgets = useEnabledWidgets();
  const cards = useMemo(() => allCards.filter((card) => !disabledWidgets.includes(card.type)), [allCards, disabledWidgets]);
  const colors = useColors();
  const fonts = useFontFamily();

  const results = useMemo<WidgetResult[]>(() => {
    const q = query.trim().toLowerCase();
    const matches = (text: string) => !q || text.toLowerCase().includes(q);
    const onRoot: WidgetResult[] = cards
      .filter((card) => {
        const def = WIDGETS[card.type];
        return matches(`${cardTitle(card)} ${def.name} ${def.summary(card)}`);
      })
      .map((card) => ({ kind: 'card', card }));
    const toAdd: WidgetResult[] = enabledWidgets.filter((type) => matches(WIDGETS[type].name)).map((type) => ({ kind: 'add', type }));
    return [...onRoot, ...toAdd];
  }, [cards, enabledWidgets, query]);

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
    return <Text style={[styles.empty, { color: colors.textFaint, fontFamily: fonts.regular }]}>No widgets match “{query.trim()}”</Text>;
  }

  return (
    <FlatList
      data={results}
      keyExtractor={(result) => (result.kind === 'card' ? result.card.id : `add:${result.type}`)}
      // Best match at the bottom, next to the query.
      inverted
      style={styles.results}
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
              <Text style={[styles.rowLabel, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
                {item.kind === 'card' ? cardTitle(item.card) : `Add ${def.name}`}
              </Text>
              <Text style={[styles.rowSub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
                {item.kind === 'card' ? `On Root: ${def.summary(item.card)}` : 'New widget on Root'}
              </Text>
            </View>
            {item.kind === 'add' ? <Plus size={18} color={colors.textFaint} /> : null}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  body: {
    flexShrink: 1,
    paddingHorizontal: SEARCH_BAR.side,
    gap: 10,
  },
  results: {
    flexGrow: 0,
    flexShrink: 1,
  },
  command: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  commandTitle: {
    fontSize: 17,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: SEARCH_BAR.height,
    paddingHorizontal: 20,
  },
  input: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 0,
  },
  list: {
    paddingVertical: 4,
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
    paddingVertical: 16,
  },
});
