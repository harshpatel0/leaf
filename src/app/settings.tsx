import { reloadAppAsync } from 'expo';
import * as Application from 'expo-application';
import * as IntentLauncher from 'expo-intent-launcher';
import { router } from 'expo-router';
import {
  BellRing,
  EyeOff,
  Home,
  LayoutPanelLeft,
  Image as ImageIcon,
  Layers,
  ChevronsUp,
  LayoutGrid,
  Minimize2,
  Palette,
  Pin,
  Radio as RadioIcon,
  RotateCcw,
  Rows3,
  Search,
  Shapes,
  Shrink,
  Sparkles,
  Timer,
  Wand2,
  Type,
  Vibrate,
  Wallpaper,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RNLauncherKitHelper } from 'react-native-launcher-kit';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccentSheet } from '@/components/settings/AccentSheet';
import { AutoCategoriseSheet } from '@/components/settings/AutoCategoriseSheet';
import { BackgroundSheet } from '@/components/settings/BackgroundSheet';
import { DRAWER_POSITION_LABEL, DrawerPositionSheet } from '@/components/settings/DrawerPositionSheet';
import { HapticsSheet } from '@/components/settings/HapticsSheet';
import { HiddenAppsSheet } from '@/components/settings/HiddenAppsSheet';
import { LiveHiddenSheet } from '@/components/settings/LiveHiddenSheet';
import { IconPackSheet } from '@/components/settings/IconPackSheet';
import { ACCENT_PRESETS, SURFACE_STYLE_LABEL, THEME_LABEL, THEME_ORDER, type SurfaceStyle } from '@/consts/colors';
import { FONT_FAMILY_LABEL, FONT_FAMILY_ORDER, FONT_WEIGHTS } from '@/consts/fonts';
import { BOTTOM_BAR_SPACE } from '@/consts/layout';
import { THEME_ICON } from '@/consts/themeIcons';
import { SettingsSearchContext, useSettingsSearchStore } from '@/context/SettingsSearchContext';
import { PRESET_BACKGROUNDS } from '@/consts/backgrounds';
import { useBackgroundStore } from '@/data/backgroundStore';
import { useHiddenAppsStore } from '@/data/hiddenAppsStore';
import { useIconPackStore } from '@/data/iconPackStore';
import { useUiStore, type IconSource } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { restartApp } from '@/native/apps';
import { hasNotificationAccess } from '@/native/notifications';
import { hasUsageAccess } from '@/native/usageStats';
import { OptionSheet, type SheetOption } from '@/ui/OptionSheet';
import { Row } from '@/ui/Row';
import { PressableSurface } from '@/ui/Surface';

type SheetId = 'theme' | 'surface' | 'accent' | 'font' | 'iconSource' | 'iconPacks' | 'hidden' | 'background' | 'haptics' | 'autoCategorise' | 'liveHidden' | 'drawerPosition';

const THEME_DESCRIPTION = {
  light: 'Your wallpaper under a light tint',
  dark: 'Your wallpaper under a dark tint',
  focus: 'Pure black, no wallpaper',
  sun: 'Pure white, no wallpaper',
} as const;

const SURFACE_OPTIONS: SheetOption<SurfaceStyle>[] = [
  { value: 'classic', label: 'Classic', description: 'Flat, solid tiles — Ratio 2 & 3' },
  { value: 'glass', label: 'Glass', description: 'Frosted, see-through tiles — Ratio 4' },
];

const ICON_SOURCE_LABEL: Record<IconSource, string> = {
  system: 'System',
  lineart: 'Line art',
  iconpack: 'Icon packs',
};

const ICON_SOURCE_OPTIONS: SheetOption<IconSource>[] = [
  { value: 'system', label: 'System', description: 'Each app’s own icon' },
  { value: 'lineart', label: 'Line art', description: 'Monochrome outline icons' },
  { value: 'iconpack', label: 'Icon packs', description: 'From the icon packs you choose' },
];

/** Reloads Leaf (in release builds too), after asking. Settings and cards are saved, so nothing is lost. */
function confirmRestart() {
  Alert.alert('Restart Leaf?', 'Leaf closes and opens again. Your setup stays as it is.', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Restart',
      // A fresh process (frees everything); a JS reload on builds from before that existed.
      onPress: () => {
        if (!restartApp()) void reloadAppAsync('Restart from Settings').catch(() => {});
      },
    },
  ]);
}

export default function SettingsScreen() {
  const blurEnabled = useUiStore((state) => state.blurEnabled);
  const setBlurEnabled = useUiStore((state) => state.setBlurEnabled);
  const iconSource = useUiStore((state) => state.iconSource);
  const setIconSource = useUiStore((state) => state.setIconSource);
  const isHomeApp = useUiStore((state) => state.isHomeApp);
  const setIsHomeApp = useUiStore((state) => state.setIsHomeApp);
  const fontFamily = useUiStore((state) => state.fontFamily);
  const setFontFamily = useUiStore((state) => state.setFontFamily);
  const theme = useUiStore((state) => state.theme);
  const setTheme = useUiStore((state) => state.setTheme);
  const accent = useUiStore((state) => state.accent);
  const surfaceStyle = useUiStore((state) => state.surfaceStyle);
  const setSurfaceStyle = useUiStore((state) => state.setSurfaceStyle);
  const selectedPackCount = useIconPackStore((state) => state.selectedPacks.length);
  const hiddenCount = useHiddenAppsStore((state) => state.hiddenAppPackages.length);
  const backgroundSource = useBackgroundStore((state) => state.source);
  const presetId = useBackgroundStore((state) => state.presetId);
  const hapticStrength = useUiStore((state) => state.hapticStrength);
  const showPinnedInRoot = useUiStore((state) => state.showPinnedInRoot);
  const pinnedStripOnRoot = useUiStore((state) => state.pinnedStripOnRoot);
  const searchHiddenApps = useUiStore((state) => state.searchHiddenApps);
  const ownLiveUpdates = useUiStore((state) => state.ownLiveUpdates);
  const searchHiddenShortcuts = useUiStore((state) => state.searchHiddenShortcuts);
  const closeAnimation = useUiStore((state) => state.closeAnimation);
  const slimPinned = useUiStore((state) => state.slimPinned);
  const compactCards = useUiStore((state) => state.compactCards);
  const setPinnedStripOnRoot = useUiStore((state) => state.setPinnedStripOnRoot);
  const setShowPinnedInRoot = useUiStore((state) => state.setShowPinnedInRoot);
  const drawerVertical = useUiStore((state) => state.drawerVertical);
  const drawerHorizontal = useUiStore((state) => state.drawerHorizontal);
  const autoPinLive = useUiStore((state) => state.autoPinLive);
  const hidePinnedTiles = useUiStore((state) => state.hidePinnedTiles);
  const setHidePinnedTiles = useUiStore((state) => state.setHidePinnedTiles);
  const setAutoPinLive = useUiStore((state) => state.setAutoPinLive);
  const liveHiddenCount = useUiStore((state) => state.liveHiddenPackages.length);

  const backgroundLabel =
    backgroundSource === 'system'
      ? 'System wallpaper'
      : backgroundSource === 'photo'
        ? (PRESET_BACKGROUNDS.find((preset) => preset.id === presetId)?.photographer ?? 'Your photo')
        : 'See-through';
  const fonts = useFontFamily();
  const colors = useColors();
  const settingsQuery = useSettingsSearchStore((state) => state.query);
  const setSettingsQuery = useSettingsSearchStore((state) => state.setQuery);

  const [sheet, setSheet] = useState<SheetId | null>(null);
  /** Sheet to open as the current one closes (e.g. Icon style → Icon packs). */
  const nextSheet = useRef<SheetId | null>(null);
  const closeSheet = useCallback(() => {
    setSheet(nextSheet.current);
    nextSheet.current = null;
  }, []);

  // The bottom bar is a settings filter only while this screen is open.
  useEffect(() => () => setSettingsQuery(''), [setSettingsQuery]);

  const [usageAccessGranted, setUsageAccessGranted] = useState(false);
  const [notificationAccessGranted, setNotificationAccessGranted] = useState(false);

  const refreshHomeAppStatus = useCallback(() => {
    RNLauncherKitHelper.getDefaultLauncherPackageName()
      .then((defaultPackage) => setIsHomeApp(defaultPackage === Application.applicationId))
      .catch(() => {});
  }, [setIsHomeApp]);

  const refreshAccessStatus = useCallback(() => {
    hasUsageAccess().then(setUsageAccessGranted);
    hasNotificationAccess().then(setNotificationAccessGranted);
  }, []);

  useEffect(() => {
    refreshHomeAppStatus();
    refreshAccessStatus();

    // Re-check after returning from the system Settings screens (usage/notification
    // access can only be granted there, never requested inline).
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshHomeAppStatus();
        refreshAccessStatus();
      }
    });
    return () => subscription.remove();
  }, [refreshHomeAppStatus, refreshAccessStatus]);

  const requestDefaultLauncher = async () => {
    try {
      await RNLauncherKitHelper.requestDefaultLauncher();
    } finally {
      refreshHomeAppStatus();
    }
  };

  const themeOptions: SheetOption<(typeof THEME_ORDER)[number]>[] = THEME_ORDER.map((id) => {
    const Icon = THEME_ICON[id];
    return {
      value: id,
      label: THEME_LABEL[id],
      description: THEME_DESCRIPTION[id],
      icon: <Icon size={20} color={colors.textMuted} />,
    };
  });

  const fontOptions = FONT_FAMILY_ORDER.map((id) => ({
    value: id,
    label: FONT_FAMILY_LABEL[id],
    labelStyle: { fontFamily: FONT_WEIGHTS[id].medium, fontSize: 20 },
  }));

  const ThemeIcon = THEME_ICON[theme];
  const accentName = ACCENT_PRESETS.find((preset) => preset.value.toLowerCase() === accent.toLowerCase())?.name ?? 'Custom';

  const openUsageAccessSettings = () =>
    IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.USAGE_ACCESS_SETTINGS);
  const openNotificationAccessSettings = () =>
    IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.NOTIFICATION_LISTENER_SETTINGS);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.backgroundSolid }]} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Text style={[styles.title, { fontFamily: fonts.heavy, color: colors.text }]}>Settings</Text>
        <PressableSurface material="inset" radius={18} onPress={() => router.back()} hitSlop={12} style={styles.close}>
          <X size={18} color={colors.text} />
        </PressableSurface>
      </View>

      <SettingsSearchContext.Provider value={settingsQuery}>
        <ScrollView contentContainerStyle={{ paddingBottom: BOTTOM_BAR_SPACE }} keyboardShouldPersistTaps="handled">
          <Row variant="header" label="Launcher" />
          <Row
            variant="nav"
            icon={<Home size={18} color={isHomeApp ? colors.accent : colors.textMuted} />}
            label={isHomeApp ? 'Leaf is your home app' : 'Set Leaf as home app'}
            keywords="default launcher"
            value={isHomeApp ? 'Active' : undefined}
            onPress={requestDefaultLauncher}
          />

          <Row variant="header" label="Look" />
          <Row
            variant="nav"
            icon={<ThemeIcon size={18} color={colors.textMuted} />}
            label="Theme"
            keywords="dark light focus sun"
            value={THEME_LABEL[theme]}
            onPress={() => setSheet('theme')}
          />
          <Row
            variant="nav"
            icon={<LayoutGrid size={18} color={colors.textMuted} />}
            label="Surface style"
            description="How tiles and cards are drawn"
            keywords="classic glass frosted tile"
            value={SURFACE_STYLE_LABEL[surfaceStyle]}
            onPress={() => setSheet('surface')}
          />
          <Row
            variant="nav"
            icon={<Palette size={18} color={colors.textMuted} />}
            label="Accent"
            keywords="color colour lime"
            value={accentName}
            trailing={<View style={[styles.swatch, { backgroundColor: accent }]} />}
            onPress={() => setSheet('accent')}
          />
          <Row
            variant="nav"
            icon={<Type size={18} color={colors.textMuted} />}
            label="Font"
            keywords="typeface"
            value={FONT_FAMILY_LABEL[fontFamily]}
            onPress={() => setSheet('font')}
          />
          <Row
            variant="toggle"
            icon={<Sparkles size={18} color={colors.textMuted} />}
            label="Frosted surfaces"
            description="Bar, tiles and widgets blur the background behind them · needs a Leaf background"
            value={blurEnabled}
            onValueChange={setBlurEnabled}
          />
          <Row
            variant="toggle"
            icon={<Minimize2 size={18} color={colors.textMuted} />}
            label="Close animation"
            description="Coming home, the app shrinks back into its tile · off: Android's own animation, and the tile gives a little bounce"
            keywords="launch return home transition app closing"
            value={closeAnimation}
            onValueChange={(on) => useUiStore.getState().setCloseAnimation(on)}
          />

          <Row
            variant="nav"
            icon={<ImageIcon size={18} color={colors.textMuted} />}
            label="Background"
            description="Light & Dark themes"
            keywords="wallpaper photo unsplash blur"
            value={backgroundLabel}
            onPress={() => setSheet('background')}
          />
          {backgroundSource === 'system' ? (
            <Row
              variant="nav"
              icon={<Wallpaper size={18} color={colors.textMuted} />}
              label="Change wallpaper"
              description="Opens Android's wallpaper picker · Leaf updates when you're back"
              keywords="system wallpaper"
              onPress={() => void IntentLauncher.startActivityAsync('android.intent.action.SET_WALLPAPER').catch(() => {})}
            />
          ) : null}

          <Row variant="header" label="Tiles" />
          <Row
            variant="nav"
            icon={<LayoutPanelLeft size={18} color={colors.textMuted} />}
            label="Drawer position"
            description="Top, middle or bottom · left, centre or right"
            keywords="align layout place drawers"
            value={DRAWER_POSITION_LABEL(drawerVertical, drawerHorizontal)}
            onPress={() => setSheet('drawerPosition')}
          />
          <Row
            variant="nav"
            icon={<Wand2 size={18} color={colors.textMuted} />}
            label="Auto-categorise"
            description="Sort apps into Productivity, Creativity, Social, Entertainment, Lifestyle and Games"
            keywords="drawers sort organise organize categories"
            onPress={() => setSheet('autoCategorise')}
          />
          <Row
            variant="toggle"
            icon={<ChevronsUp size={18} color={colors.textMuted} />}
            label="Tuck pinned tiles away"
            description="They wait below the screen · a gentle swipe up on Tiles brings them up, folding pinned widgets away"
            keywords="hide pinned apps swipe up tray dock"
            value={hidePinnedTiles}
            onValueChange={setHidePinnedTiles}
          />

          <Row variant="header" label="Root" />
          <Row
            variant="toggle"
            icon={<Pin size={18} color={colors.textMuted} />}
            label="Keep pinned cards on screen"
            description="The pinned strip stays at the top of every page, like the search bar · off: it lives on Tiles"
            keywords="pinned strip live root top"
            value={pinnedStripOnRoot}
            onValueChange={setPinnedStripOnRoot}
          />
          <Row
            variant="toggle"
            icon={<Rows3 size={18} color={colors.textMuted} />}
            label="Slim pinned cards"
            description="Shorter pinned strips with smaller text, one line each"
            keywords="pinned strip compact small thin"
            value={slimPinned}
            onValueChange={(on) => useUiStore.getState().setSlimPinned(on)}
          />
          <Row
            variant="toggle"
            icon={<Shrink size={18} color={colors.textMuted} />}
            label="Compact cards"
            description="Root cards with less padding and a smaller title"
            keywords="root cards small smaller compact dense"
            value={compactCards}
            onValueChange={(on) => useUiStore.getState().setCompactCards(on)}
          />
          <Row
            variant="toggle"
            icon={<BellRing size={18} color={colors.textMuted} />}
            label="Live notifications for running cards"
            description="A running timer or stopwatch, a flight in the air and live games show in your notifications (Live Updates on Android 16)"
            keywords="live update notification ongoing timer flight sports"
            value={ownLiveUpdates}
            onValueChange={(on) => useUiStore.getState().setOwnLiveUpdates(on)}
          />
          <Row
            variant="toggle"
            icon={<Pin size={18} color={colors.textMuted} />}
            label="Show pinned widgets in Root"
            description="As full cards in the feed · off: pinned ones live only in the strip"
            value={showPinnedInRoot}
            onValueChange={setShowPinnedInRoot}
          />
          <Row
            variant="toggle"
            icon={<RadioIcon size={18} color={colors.textMuted} />}
            label="Automatically pin live notifications"
            description="What's playing, downloads, timers and rides show at the top of Tiles"
            keywords="live notification media music pinned"
            value={autoPinLive}
            onValueChange={setAutoPinLive}
          />
          <Row
            variant="nav"
            icon={<EyeOff size={18} color={colors.textMuted} />}
            label="Hidden from Live"
            description="Apps kept off the Live card"
            keywords="live notification hide"
            value={liveHiddenCount === 0 ? 'None' : String(liveHiddenCount)}
            onPress={() => setSheet('liveHidden')}
          />

          <Row variant="header" label="Feel" />
          <Row
            variant="nav"
            icon={<Vibrate size={18} color={colors.textMuted} />}
            label="Haptics"
            keywords="vibration strength"
            value={hapticStrength === 0 ? 'Off' : `${Math.round(hapticStrength * 100)}%`}
            onPress={() => setSheet('haptics')}
          />

          <Row variant="header" label="Icons" />
          <Row
            variant="nav"
            icon={<Shapes size={18} color={colors.textMuted} />}
            label="Icon style"
            keywords="app icons line art system"
            value={ICON_SOURCE_LABEL[iconSource]}
            onPress={() => setSheet('iconSource')}
          />
          <Row
            variant="nav"
            icon={<Layers size={18} color={colors.textMuted} />}
            label="Icon packs"
            description={iconSource === 'iconpack' ? undefined : 'Picking one switches Icon style to Icon packs'}
            value={selectedPackCount === 0 ? 'None' : `${selectedPackCount} selected`}
            onPress={() => setSheet('iconPacks')}
          />

          <Row variant="header" label="Apps" />
          <Row
            variant="nav"
            icon={<EyeOff size={18} color={colors.textMuted} />}
            label="Hidden apps"
            description="Pick apps to keep out of Tiles, the Drawer and search"
            keywords="hide"
            value={hiddenCount === 0 ? 'None' : String(hiddenCount)}
            onPress={() => setSheet('hidden')}
          />
          <Row
            variant="toggle"
            icon={<Search size={18} color={colors.textMuted} />}
            label="Find hidden apps in search"
            description="They stay out of Tiles and the Drawer, but searching by name still finds them"
            keywords="hidden search show"
            value={searchHiddenApps}
            onValueChange={(on) => useUiStore.getState().setSearchHiddenApps(on)}
          />
          <Row
            variant="toggle"
            icon={<Search size={18} color={colors.textMuted} />}
            label="Find hidden apps’ shortcuts"
            description="Search shows their shortcuts (a new chat, an incognito tab) even when the apps don’t show"
            keywords="hidden search shortcuts"
            value={searchHiddenShortcuts}
            onValueChange={(on) => useUiStore.getState().setSearchHiddenShortcuts(on)}
          />

          <Row variant="header" label="Access" />
          <Row
            variant="nav"
            icon={<Timer size={18} color={usageAccessGranted ? colors.accent : colors.textMuted} />}
            label="Usage access"
            keywords="usage screen time"
            value={usageAccessGranted ? 'Granted' : 'Grant'}
            onPress={openUsageAccessSettings}
          />
          <Row
            variant="nav"
            icon={<BellRing size={18} color={notificationAccessGranted ? colors.accent : colors.textMuted} />}
            label="Notification access"
            keywords="notifications badges dots"
            value={notificationAccessGranted ? 'Granted' : 'Grant'}
            onPress={openNotificationAccessSettings}
          />

          <Row variant="header" label="Leaf" />
          <Row
            variant="nav"
            icon={<RotateCcw size={18} color={colors.textMuted} />}
            label="Restart Leaf"
            keywords="restart reload refresh"
            onPress={confirmRestart}
          />
        </ScrollView>
      </SettingsSearchContext.Provider>

      <OptionSheet
        visible={sheet === 'theme'}
        onClose={closeSheet}
        title="Theme"
        options={themeOptions}
        selected={theme}
        onSelect={setTheme}
      />
      <OptionSheet
        visible={sheet === 'surface'}
        onClose={closeSheet}
        title="Surface style"
        options={SURFACE_OPTIONS}
        selected={surfaceStyle}
        onSelect={setSurfaceStyle}
      />
      <OptionSheet
        visible={sheet === 'font'}
        onClose={closeSheet}
        title="Font"
        options={fontOptions}
        selected={fontFamily}
        onSelect={setFontFamily}
      />
      <OptionSheet
        visible={sheet === 'iconSource'}
        onClose={closeSheet}
        title="Icon style"
        options={ICON_SOURCE_OPTIONS}
        selected={iconSource}
        onSelect={(source) => {
          setIconSource(source);
          // Choosing packs with none picked yet goes straight on to picking them.
          if (source === 'iconpack' && useIconPackStore.getState().selectedPacks.length === 0) nextSheet.current = 'iconPacks';
        }}
      />
      <AccentSheet visible={sheet === 'accent'} onClose={closeSheet} />
      <IconPackSheet visible={sheet === 'iconPacks'} onClose={closeSheet} />
      <HiddenAppsSheet visible={sheet === 'hidden'} onClose={closeSheet} />
      <BackgroundSheet visible={sheet === 'background'} onClose={closeSheet} />
      <HapticsSheet visible={sheet === 'haptics'} onClose={closeSheet} />
      <AutoCategoriseSheet visible={sheet === 'autoCategorise'} onClose={closeSheet} />
      <LiveHiddenSheet visible={sheet === 'liveHidden'} onClose={closeSheet} />
      <DrawerPositionSheet visible={sheet === 'drawerPosition'} onClose={closeSheet} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 20,
    paddingRight: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  title: {
    fontSize: 34,
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
});
