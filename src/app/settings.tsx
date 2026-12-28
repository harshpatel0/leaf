import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { reloadAppAsync } from "expo";
import * as Application from "expo-application";
import * as IntentLauncher from "expo-intent-launcher";
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from "expo-router";
import {
  AppWindow,
  BellRing,
  EyeOff,
  Home,
  Hourglass,
  LayoutPanelLeft,
  MessageCircle,
  Image as ImageIcon,
  KeyRound,
  Layers,
  ChevronLeft,
  ChevronsDown,
  ChevronsUp,
  Clapperboard,
  LayoutGrid,
  Minimize2,
  Package,
  Palette,
  Pin,
  Radio as RadioIcon,
  RotateCcw,
  Rows3,
  Droplet,
  Lock,
  Download,
  Upload,
  Search,
  Shapes,
  Shrink,
  Compass,
  Globe,
  LockOpen,
  History,
  Database,
  Power,
  Clock,
  ListChecks,
  Monitor,
  ScrollText,
  Ban,
  Sparkles,
  Timer,
  Wand2,
  Type,
  Vibrate,
  Wallpaper,
  X,
  HeartHandshake,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  BackHandler,
  Linking,
  PermissionsAndroid,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { RNLauncherKitHelper } from "react-native-launcher-kit";
import Animated, { FadeIn, FadeInLeft, FadeInRight } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { AccentSheet } from "@/components/settings/AccentSheet";
import { AutoCategoriseSheet } from "@/components/settings/AutoCategoriseSheet";
import { BackgroundSheet } from "@/components/settings/BackgroundSheet";
import { CardDataSheet, useCardDataCount } from "@/components/settings/CardDataSheet";
import { ConnectionsSheet } from "@/components/settings/ConnectionsSheet";
import {
  DRAWER_POSITION_LABEL,
  DrawerPositionSheet,
} from "@/components/settings/DrawerPositionSheet";
import { HapticsSheet } from "@/components/settings/HapticsSheet";
import { ConnectionLogSheet } from "@/components/settings/ConnectionLogSheet";
import { AppCardsSheet } from "@/components/settings/AppCardsSheet";
import { CardPacksSheet } from "@/components/settings/CardPacksSheet";
import { confirmRemoteCards, confirmRemoteHttp, RemoteCardsSheet } from "@/components/settings/RemoteCardsSheet";
import { SleepCardsSheet } from "@/components/settings/SleepCardsSheet";
import { HiddenAppsSheet } from "@/components/settings/HiddenAppsSheet";
import { LiveHiddenSheet } from "@/components/settings/LiveHiddenSheet";
import { IconPackSheet } from "@/components/settings/IconPackSheet";
import {
  ACCENT_PRESETS,
  SURFACE_STYLE_LABEL,
  type AccentTone,
  THEME_LABEL,
  THEME_ORDER,
  type SurfaceStyle,
} from "@/consts/colors";
import {
  FONT_FAMILY_LABEL,
  FONT_FAMILY_ORDER,
  FONT_WEIGHTS,
} from "@/consts/fonts";
import { BOTTOM_BAR_SPACE } from "@/consts/layout";
import { THEME_ICON } from "@/consts/themeIcons";
import {
  SettingsSearchContext,
  useSettingsSearchStore,
} from "@/context/SettingsSearchContext";
import { PRESET_BACKGROUNDS } from "@/consts/backgrounds";
import { useBackgroundStore } from "@/data/backgroundStore";
import { SERVICES, useConnectionsStore } from "@/data/connectionsStore";
import { useChangelogStore } from "@/components/ChangelogSheet";
import { useCreditsStore } from "@/components/CreditsSheet";
import { useRootSheetStore, useRootStore } from "@/data/rootStore";
import { useHiddenAppsStore } from "@/data/hiddenAppsStore";
import { useIconPackStore } from "@/data/iconPackStore";
import { useDeskStore } from "@/desk/store";
import { GLANCE_SOURCES } from "@/glance/sources";
import { thisVersion, updateFor, useUpdateStore } from "@/updates/store";
import { LEAF_UPDATES } from "../../updates";
import { useUpdateSheet } from "@/updates/UpdateSheet";
import { useUiStore, type FolderOpenStyle, type IconSource } from "@/data/uiStore";
import { useColors } from "@/hooks/useColors";
import { useFontFamily } from "@/hooks/useFontFamily";
import { backupToFile, confirmRestore } from "@/data/backup";
import { isLockAccessEnabled, openAccessibilitySettings, restartApp } from "@/native/apps";
import { hasNotificationAccess, setDemoMode, setSmsCodes } from "@/native/notifications";
import { hasUsageAccess } from "@/native/usageStats";
import { DemoContext, DemoStage } from "@/showcase/DemoStage";
import { isDeskClip } from "@/showcase/clips";
import type { DemoId } from "@/showcase/demos";
import { OptionSheet, type SheetOption } from "@/ui/OptionSheet";
import { Row } from "@/ui/Row";
import { useAssistantSheet, useAssistantStore, type PullDownMode } from "@/assistant/store";
import { embeddingState, setEmbeddingModel } from "@/native/assistant";
import { isWidgetEnabled } from "@/root/registry";
import { toast } from "@/ui/toast";
import { isTrusted, useRemoteStore } from "@/external/store";
import { CardSettingsPane } from "@/root/CardFrame";
import { BlurOverlay, PressableSurface, Surface } from "@/ui/Surface";

type SheetId =
  | "pullDown"
  | "theme"
  | "surface"
  | "accent"
  | "font"
  | "iconSource"
  | "iconPacks"
  | "hidden"
  | "background"
  | "haptics"
  | "autoCategorise"
  | "liveHidden"
  | "glanceApps"
  | "drawerPosition"
  | "folderOpen"
  | "accentTone"
  | "connections"
  | "cardData"
  | "pauseIdle"
  | "sleepCards"
  | "remoteCards"
  | "appCards"
  | "cardPacks"
  | "connectionLog";

/** "manage" is a sub-page of Cards & data, so it isn't in GROUPS (the list on the front). */
type PageId = "home" | "look" | "root" | "cards" | "apps" | "assistant" | "glance" | "backup" | "about" | "manage";

interface Page {
  id: PageId;
  title: string;
  description: string;
  Icon: typeof Home;
  /** What the small phone at the top of the page starts with. Pages without one have no small phone. */
  demo?: DemoId;
}

/** Things big enough to have a screen of their own, listed among the pages. */
interface Place {
  title: string;
  description: string;
  Icon: typeof Home;
  href: "/wellbeing" | "/desk";
  keywords: string;
}

const GROUPS: { title: string; items: (Page | Place)[] }[] = [
  {
    title: "Make it yours",
    items: [
      { id: "look", title: "Look & feel", description: "Theme, colour, font, background and icons", Icon: Palette, demo: "home" },
      { id: "home", title: "Home & Tiles", description: "Drawers, folders and pinned apps", Icon: Home, demo: "home" },
      { id: "root", title: "Root", description: "Pinned cards and live notifications", Icon: LayoutPanelLeft, demo: "strip" },
      { id: "glance", title: "At a Glance", description: "The card on Tiles, and what shows up in it", Icon: Layers, demo: "glance" },
    ],
  },
  {
    title: "More from Leaf",
    items: [
      { id: "assistant", title: "Leaf Assistant", description: "Ask your cards", Icon: Sparkles, demo: "assistant" },
      { href: "/wellbeing", title: "Digital Wellbeing", description: "A pause before the apps that eat your day", Icon: Hourglass, keywords: "app limiter limit screen time block focus pause breath" },
      { href: "/desk", title: "LeafDesk", description: "Leaf on your computer", Icon: Monitor, keywords: "leafdesk desktop computer pc mac windows linux pair connect sync" },
    ],
  },
  {
    title: "Everything else",
    items: [
      { id: "cards", title: "Cards & data", description: "Which cards are on, their keys and what they’ve saved", Icon: ListChecks },
      { id: "apps", title: "Apps & access", description: "Hidden apps and permissions", Icon: EyeOff },
      { id: "backup", title: "Backup & advanced", description: "Back up, restore, remote cards, connection log", Icon: Database },
      { id: "about", title: "About Leaf", description: "What’s new, updates, the tour, credits, restart", Icon: History },
    ],
  },
];
const PAGES = GROUPS.flatMap((group) => group.items).filter((item): item is Page => "id" in item);
const PLACES = GROUPS.flatMap((group) => group.items).filter((item): item is Place => "href" in item);

const THEME_DESCRIPTION = {
  light: "Your wallpaper under a light tint",
  dark: "Your wallpaper under a dark tint",
  focus: "Pure black, no wallpaper",
  sun: "Pure white, no wallpaper",
  accent: "Your accent colour, darkened or lightened, no wallpaper",
  you: "Tinted from your system wallpaper (Android 12+)",
} as const;

const PAUSE_IDLE_OPTIONS: SheetOption<string>[] = [
  { value: "0", label: "Never", description: "They keep updating until you switch them off" },
  { value: "5", label: "After 5 minutes" },
  { value: "15", label: "After 15 minutes" },
  { value: "30", label: "After 30 minutes" },
  { value: "60", label: "After 1 hour" },
  { value: "180", label: "After 3 hours" },
];

function idleLabel(minutes: number): string {
  if (minutes <= 0) return "Never";
  return minutes < 60 ? `${minutes} min` : `${minutes / 60} h`;
}

/** The system time picker for when sleeping cards wake: a real clock, not a short list of hours. */
function pickWakeTime(current: number) {
  const start = new Date();
  start.setHours(current >= 0 ? Math.floor(current / 60) : 7, current >= 0 ? current % 60 : 0, 0, 0);
  DateTimePickerAndroid.open({
    value: start,
    mode: "time",
    is24Hour: false,
    onValueChange: (_event, date) => useUiStore.getState().setWakeAtMinutes(date.getHours() * 60 + date.getMinutes()),
  });
}

function wakeLabel(minutes: number): string {
  if (minutes < 0) return "Don't";
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

const PULL_DOWN_OPTIONS: SheetOption<PullDownMode>[] = [
  { value: "off", label: "Off", description: "No pull-down" },
  { value: "camera", label: "From the camera", description: "Swipe down from the camera until it glows, then let go" },
];

const FOLDER_OPEN_OPTIONS: SheetOption<FolderOpenStyle>[] = [
  { value: "full", label: "Fill the pinned area", description: "The folder takes over the bottom of the screen" },
  { value: "bubbles", label: "Bubbles", description: "Apps spring out above the folder" },
  { value: "inline", label: "Inline", description: "Apps open beside the folder, and the rest move to a new row" },
];
const FOLDER_OPEN_LABEL: Record<FolderOpenStyle, string> = { full: "Fill pinned area", bubbles: "Bubbles", inline: "Inline" };

const ACCENT_TONE_OPTIONS: SheetOption<AccentTone>[] = [
  { value: "dark", label: "Darkened", description: "A deep shade of your accent" },
  { value: "light", label: "Lightened", description: "A soft tint of your accent" },
];

const SURFACE_OPTIONS: SheetOption<SurfaceStyle>[] = [
  {
    value: "classic",
    label: "Classic",
    description: "Flat and solid",
  },
  {
    value: "glass",
    label: "Glass",
    description: "Frosted, with your background showing through",
  },
  {
    value: "aurora",
    label: "Aurora",
    description: "Tinted from your accent, drifting from one hue into the next",
  },
  {
    value: "pastel",
    label: "Pastel",
    description: "Soft, flat tints of your accent",
  },
];

const ICON_SOURCE_LABEL: Record<IconSource, string> = {
  system: "System",
  lineart: "Line art",
  iconpack: "Icon packs",
};

const ICON_SOURCE_OPTIONS: SheetOption<IconSource>[] = [
  { value: "system", label: "System", description: "Each app’s own icon" },
  {
    value: "lineart",
    label: "Line art",
    description: "Monochrome outline icons",
  },
  {
    value: "iconpack",
    label: "Icon packs",
    description: "From the icon packs you choose",
  },
];

/**
 * Read verification codes from texts: Android hides codes from notifications, so Leaf reads the text itself. Asks for the
 * SMS permission; on a sideloaded install Android can block that until "Allow restricted settings" is switched on.
 */
async function enableSmsCodes() {
  const permission = "android.permission.RECEIVE_SMS" as const;
  let granted = await PermissionsAndroid.check(permission);
  if (!granted) {
    granted =
      (await PermissionsAndroid.request(permission, {
        title: "Read codes from texts",
        message:
          "Android hides verification codes from notifications, so Leaf reads the text itself as it arrives. It keeps only the code, for ten minutes, and never the message.",
        buttonPositive: "Allow",
        buttonNegative: "Not now",
      })) === PermissionsAndroid.RESULTS.GRANTED;
  }
  if (granted) {
    useUiStore.getState().setSmsCodes(true);
    setSmsCodes(true);
    return;
  }
  Alert.alert(
    "Texts aren’t allowed yet",
    "Open Leaf’s app info, then Permissions → SMS → Allow. If Android says it is restricted, tap ⋮ at the top right and choose Allow restricted settings first.",
    [
      { text: "Not now", style: "cancel" },
      { text: "Open app info", onPress: () => void Linking.openSettings() },
    ],
  );
}

/** Reloads Leaf (in release builds too), after asking. Settings and cards are saved, so nothing is lost. */
function confirmRestart() {
  Alert.alert(
    "Restart Leaf?",
    "Leaf closes and opens again. Your setup stays as it is.",
    [
      { text: "Cancel", style: "cancel" },
      {
        text: "Restart",
        // A fresh process (frees everything); a JS reload on builds from before that existed.
        onPress: () => {
          if (!restartApp())
            void reloadAppAsync("Restart from Settings").catch(() => {});
        },
      },
    ],
  );
}

function confirmBackup() {
  void backupToFile()
    .then((name) => {
      if (name)
        Alert.alert(
          "Backed up",
          `Saved as ${name}. It includes any API keys you added under Connections.`,
        );
    })
    .catch(() =>
      Alert.alert(
        "Backup failed",
        "Leaf couldn’t write the file there. Try another folder.",
      ),
    );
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
  const selectedPackCount = useIconPackStore(
    (state) => state.selectedPacks.length,
  );
  const hiddenCount = useHiddenAppsStore(
    (state) => state.hiddenAppPackages.length,
  );
  const backgroundSource = useBackgroundStore((state) => state.source);
  const presetId = useBackgroundStore((state) => state.presetId);
  const hapticStrength = useUiStore((state) => state.hapticStrength);
  const demoMode = useUiStore((state) => state.demoMode);
  const newLeaf = useUpdateStore(updateFor);
  const showPinnedInRoot = useUiStore((state) => state.showPinnedInRoot);
  const pinnedStripOnRoot = useUiStore((state) => state.pinnedStripOnRoot);
  const searchHiddenApps = useUiStore((state) => state.searchHiddenApps);
  const ownLiveUpdates = useUiStore((state) => state.ownLiveUpdates);
  const pauseIdleMinutes = useUiStore((state) => state.pauseIdleMinutes);
  const wakeAtMinutes = useUiStore((state) => state.wakeAtMinutes);
  const sleepTypeCount = useUiStore((state) => state.sleepTypes.length);
  const connectionLog = useUiStore((state) => state.connectionLog);
  const searchHiddenShortcuts = useUiStore(
    (state) => state.searchHiddenShortcuts,
  );
  const closeAnimation = useUiStore((state) => state.closeAnimation);
  const slimPinned = useUiStore((state) => state.slimPinned);
  const jumpPinnedLook = useUiStore((state) => state.jumpPinnedLook);
  const compactCards = useUiStore((state) => state.compactCards);
  const cheekyEmpty = useUiStore((state) => state.cheekyEmpty);
  const messageStrip = useUiStore((state) => state.messageStrip);
  const smsCodes = useUiStore((state) => state.smsCodes);
  const glanceOff = useUiStore((state) => state.glanceOff);
  const glanceApps = useUiStore((state) => state.glanceApps);
  const setPinnedStripOnRoot = useUiStore(
    (state) => state.setPinnedStripOnRoot,
  );
  const setShowPinnedInRoot = useUiStore((state) => state.setShowPinnedInRoot);
  const drawerVertical = useUiStore((state) => state.drawerVertical);
  const drawerHorizontal = useUiStore((state) => state.drawerHorizontal);
  const folderOpen = useUiStore((state) => state.folderOpen);
  const widgetsMatchTheme = useUiStore((state) => state.widgetsMatchTheme);
  const accentTone = useUiStore((state) => state.accentTone);
  const autoPinLive = useUiStore((state) => state.autoPinLive);
  const liveInGlance = useUiStore((state) => state.liveInGlance);
  const mediaInGlance = useUiStore((state) => state.mediaInGlance);
  const useDrawers = useUiStore((state) => state.useDrawers);
  const doubleTapLock = useUiStore((state) => state.doubleTapLock);
  const [lockAccess, setLockAccess] = useState(() => isLockAccessEnabled());
  // Switched on in Android's settings, then back here: re-check.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") setLockAccess(isLockAccessEnabled());
    });
    return () => sub.remove();
  }, []);
  const setDoubleTapLock = (on: boolean) => {
    useUiStore.getState().setDoubleTapLock(on);
    if (!on || isLockAccessEnabled()) return;
    Alert.alert(
      "Allow Leaf to lock the screen",
      "Android only lets apps lock the screen through Accessibility. Find Leaf in the list and switch it on. It doesn’t read or watch anything on your screen.",
      [
        { text: "Not now", style: "cancel" },
        { text: "Open settings", onPress: openAccessibilitySettings },
      ],
    );
  };
  const progressAsLive = useUiStore((state) => state.progressAsLive);
  const hidePinnedTiles = useUiStore((state) => state.hidePinnedTiles);
  const rememberPullOut = useUiStore((state) => state.rememberPullOut);
  const setHidePinnedTiles = useUiStore((state) => state.setHidePinnedTiles);
  const setAutoPinLive = useUiStore((state) => state.setAutoPinLive);
  const liveHiddenCount = useUiStore(
    (state) => state.liveHiddenPackages.length,
  );
  const disabledCards = useRootStore((state) => state.disabledWidgets.filter((type) => type !== "remote").length);
  const remoteOn = useRemoteStore((state) => state.enabled);
  const remoteHttp = useRemoteStore((state) => state.allowHttp);
  const remoteServers = useRemoteStore((state) => state.servers.filter((server) => !server.app && !server.pack).length);
  const deskPaired = useDeskStore((state) => state.computers.length > 0);
  const cardPacks = useRemoteStore((state) => state.servers.filter((server) => server.pack).length);
  const cardApps = useRemoteStore((state) => state.servers.filter((server) => server.app && isTrusted(server.app)).length);
  const assistantOn = useAssistantStore((state) => state.enabled);
  const naasChosen = useAssistantStore((state) => state.naas);
  const assistantSearch = useAssistantStore((state) => state.replaceSearch);
  const assistantPullDown = useAssistantStore((state) => state.pullDownMode);
  const assistantTemp = useAssistantStore((state) => state.tempCards);
  const assistantDeleted = useAssistantStore((state) => state.useDeleted);
  const assistantSpeaks = useAssistantStore((state) => state.speakReplies);
  const assistantEmbedding = useAssistantStore((state) => state.embedding);
  const assistantAnything = useAssistantStore((state) => state.answerAnything);
  // The embedding model ships inside the app and is unpacked only when this is switched on.
  const [embeddingBytes] = useState(() => embeddingState()?.shippedBytes ?? 0);
  const embeddingDescription =
    embeddingBytes <= 0
      ? "This build of Leaf doesn’t include it"
      : `Understands more ways of saying things. ${(embeddingBytes / 1_000_000).toFixed(1)} MB, and never goes online`;
  const switchEmbedding = (on: boolean) => {
    if (!on) {
      setEmbeddingModel(false);
      useAssistantStore.getState().setEmbedding(false);
      return;
    }
    if (embeddingBytes <= 0) return toast("This build of Leaf doesn’t include the embedding model");
    if (!setEmbeddingModel(true)) return toast("Couldn’t unpack the embedding model");
    useAssistantStore.getState().setEmbedding(true);
  };
  // The No card (NaaS) being switched off turns the unresolved-question option off with it.
  const noCardOn = useRootStore((state) => !state.disabledWidgets.includes("no")) && isWidgetEnabled("no");
  const cardDataCount = useCardDataCount();
  const connectedCount = useConnectionsStore(
    (state) => SERVICES.filter((s) => state.keys[s.id]).length,
  );

  const unsplashBy = useBackgroundStore(
    (state) => state.unsplash?.photographer ?? null,
  );
  const backgroundLabel =
    backgroundSource === "system"
      ? "System wallpaper"
      : backgroundSource === "photo"
        ? (unsplashBy ??
          (presetId?.startsWith("gen:") ? "Generated" : null) ??
          PRESET_BACKGROUNDS.find((preset) => preset.id === presetId)
            ?.photographer ??
          "Your photo")
        : "See-through";
  const fonts = useFontFamily();
  const colors = useColors();
  const settingsQuery = useSettingsSearchStore((state) => state.query);
  const setSettingsQuery = useSettingsSearchStore((state) => state.setQuery);

  // A card's Connections button opens Settings straight onto the sheet.
  const { open } = useLocalSearchParams<{ open?: string }>();
  const [sheet, setSheet] = useState<SheetId | null>(
    open === "connections" ? "connections" : null,
  );
  /** Sheet to open as the current one closes (e.g. Icon style → Icon packs). */
  const nextSheet = useRef<SheetId | null>(null);
  const closeSheet = useCallback(() => {
    setSheet(nextSheet.current);
    nextSheet.current = null;
  }, []);

  // The bottom bar is a settings filter only while this screen is open.
  useEffect(() => () => setSettingsQuery(""), [setSettingsQuery]);

  // null = the list of pages. Searching shows matching rows from every page.
  const [page, setPage] = useState<PageId | null>(null);
  // Which way the last page change went, so the new page slides in from that side.
  const [back, setBack] = useState(false);
  /** What the small phone at the top is acting out: the page's own to start with, then the setting you last touched. */
  const [demo, setDemo] = useState<DemoId | null>(null);
  const focused = useIsFocused();
  const { height } = useWindowDimensions();
  const goTo = (id: PageId) => {
    setBack(false);
    setPage(id);
    setDemo(PAGES.find((p) => p.id === id)?.demo ?? null);
  };
  const searching = settingsQuery.length > 0;
  const on = (id: PageId) => (searching && id !== "manage") || page === id;
  const stage = !searching && page !== null ? demo : null;
  const pageTitle = page === "manage" ? "Manage cards" : (PAGES.find((p) => p.id === page)?.title ?? "Settings");
  const goBack = useCallback(() => {
    setBack(true);
    setPage((current) => (current === "manage" ? "cards" : null));
    setDemo(null);
  }, []);
  // Only while this screen is in front: Digital Wellbeing, the tour and the overview open over it, and Back is theirs.
  useFocusEffect(
    useCallback(() => {
      if (page === null) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        goBack();
        return true;
      });
      return () => sub.remove();
    }, [page, goBack]),
  );
  const everyCard = useRootStore((state) => state.cards);
  const disabledWidgets = useRootStore((state) => state.disabledWidgets);
  const rootCards = everyCard.filter((card) => !disabledWidgets.includes(card.type));

  const [usageAccessGranted, setUsageAccessGranted] = useState(false);
  const [notificationAccessGranted, setNotificationAccessGranted] =
    useState(false);

  const refreshHomeAppStatus = useCallback(() => {
    RNLauncherKitHelper.getDefaultLauncherPackageName()
      .then((defaultPackage) =>
        setIsHomeApp(defaultPackage === Application.applicationId),
      )
      .catch(() => {});
  }, [setIsHomeApp]);

  const [smsAccessGranted, setSmsAccessGranted] = useState(false);

  const refreshAccessStatus = useCallback(() => {
    hasUsageAccess().then(setUsageAccessGranted);
    hasNotificationAccess().then(setNotificationAccessGranted);
    void PermissionsAndroid.check("android.permission.RECEIVE_SMS").then(setSmsAccessGranted);
  }, []);

  useEffect(() => {
    refreshHomeAppStatus();
    refreshAccessStatus();

    // Re-check after returning from the system Settings screens (usage/notification
    // access can only be granted there, never requested inline).
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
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

  const themeOptions: SheetOption<(typeof THEME_ORDER)[number]>[] =
    THEME_ORDER.map((id) => {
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
  const accentName =
    ACCENT_PRESETS.find(
      (preset) => preset.value.toLowerCase() === accent.toLowerCase(),
    )?.name ?? "Custom";

  const openUsageAccessSettings = () =>
    IntentLauncher.startActivityAsync(
      IntentLauncher.ActivityAction.USAGE_ACCESS_SETTINGS,
    );
  const openNotificationAccessSettings = () =>
    IntentLauncher.startActivityAsync(
      IntentLauncher.ActivityAction.NOTIFICATION_LISTENER_SETTINGS,
    );

  return (
    <SafeAreaView
      style={styles.container}
      edges={["top", "bottom"]}
    >
      {/* Your own background, fully blurred, instead of a flat colour. */}
      <BlurOverlay />
      <View style={styles.topBar}>
        {page !== null && !searching ? (
          <PressableSurface
            material="inset"
            radius={18}
            onPress={goBack}
            hitSlop={12}
            style={styles.close}
          >
            <ChevronLeft size={18} color={colors.text} />
          </PressableSurface>
        ) : null}
        <Text
          numberOfLines={1}
          style={[
            styles.title,
            { fontFamily: fonts.heavy, color: colors.text },
            page !== null && !searching && { marginLeft: 14 },
          ]}
        >
          {searching ? "Settings" : pageTitle}
        </Text>
        <PressableSurface
          material="inset"
          radius={18}
          onPress={() => router.back()}
          hitSlop={12}
          style={styles.close}
        >
          <X size={18} color={colors.text} />
        </PressableSurface>
      </View>

      <SettingsSearchContext.Provider value={settingsQuery}>
      <DemoContext.Provider value={stage ? { demo: stage, show: (next) => !isDeskClip(next) && setDemo(next) } : null}>
        {stage ? (
          <Animated.View key={page} entering={FadeIn.duration(260)} style={[styles.stage, sheet !== null && styles.aside]}>
            {/* A sheet has its own, so this one steps aside. */}
            <DemoStage demo={stage} height={Math.round(height * 0.32)} playing={focused && sheet === null} />
          </Animated.View>
        ) : null}
        <Animated.ScrollView
          key={searching ? "search" : (page ?? "list")}
          entering={(back ? FadeInLeft : FadeInRight).duration(220)}
          contentContainerStyle={{ paddingBottom: BOTTOM_BAR_SPACE }}
          keyboardShouldPersistTaps="handled"
        >
          {!searching && page === null
            ? GROUPS.map((group) => (
                <View key={group.title}>
                  <Row variant="header" label={group.title} />
                  {group.items.map((item) => (
                    <Row
                      key={item.title}
                      variant="nav"
                      icon={<item.Icon size={18} color={colors.textMuted} />}
                      label={item.title}
                      description={item.description}
                      onPress={() => ("id" in item ? goTo(item.id) : router.push(item.href))}
                    />
                  ))}
                </View>
              ))
            : null}
          {searching
            ? PLACES.map((place) => (
                <Row
                  key={place.href}
                  variant="nav"
                  icon={<place.Icon size={18} color={colors.textMuted} />}
                  label={place.title}
                  description={place.description}
                  keywords={place.keywords}
                  onPress={() => router.push(place.href)}
                />
              ))
            : null}

          {on("home") ? (
            <>
          <Row variant="header" label="Launcher" />
          <Row
            variant="nav"
            icon={
              <Home
                size={18}
                color={isHomeApp ? colors.accent : colors.textMuted}
              />
            }
            label={isHomeApp ? "Leaf is your home app" : "Set Leaf as home app"}
            keywords="default launcher"
            value={isHomeApp ? "Active" : undefined}
            onPress={requestDefaultLauncher}
          />

          <Row
            variant="toggle"
            icon={<Lock size={18} color={colors.textMuted} />}
            label="Double tap to lock"
            demo="lock"
            description={
              doubleTapLock && !lockAccess
                ? "Needs Accessibility access. Turn this off and on to open Android’s settings"
                : undefined
            }
            keywords="lock screen sleep double tap accessibility"
            value={doubleTapLock}
            onValueChange={setDoubleTapLock}
          />

            </>
          ) : null}

          {on("look") ? (
            <>
          <Row variant="header" label="Look" />
          <Row
            variant="nav"
            icon={<ThemeIcon size={18} color={colors.textMuted} />}
            label="Theme"
            keywords="dark light focus sun"
            value={THEME_LABEL[theme]}
            onPress={() => setSheet("theme")}
          />
          {theme === "accent" ? (
            <Row
              variant="nav"
              icon={<Droplet size={18} color={colors.textMuted} />}
              label="Accent theme"
              keywords="accent theme dark light darken lighten tone"
              value={accentTone === "light" ? "Lightened" : "Darkened"}
              onPress={() => setSheet("accentTone")}
            />
          ) : null}
          <Row
            variant="nav"
            icon={<LayoutGrid size={18} color={colors.textMuted} />}
            label="Surface style"
            keywords="classic glass frosted tile"
            value={SURFACE_STYLE_LABEL[surfaceStyle]}
            onPress={() => setSheet("surface")}
          />
          <Row
            variant="nav"
            icon={<Palette size={18} color={colors.textMuted} />}
            label="Accent"
            keywords="color colour lime"
            value={accentName}
            trailing={
              <View style={[styles.swatch, { backgroundColor: accent }]} />
            }
            onPress={() => setSheet("accent")}
          />
          <Row
            variant="nav"
            icon={<Type size={18} color={colors.textMuted} />}
            label="Font"
            keywords="typeface"
            value={FONT_FAMILY_LABEL[fontFamily]}
            onPress={() => setSheet("font")}
          />
          <Row
            variant="toggle"
            icon={<Minimize2 size={18} color={colors.textMuted} />}
            label="Close animation"
            demo="close"
            description="Apps shrink back into their tile"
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
            onPress={() => setSheet("background")}
          />
          {backgroundSource === "system" ? (
            <Row
              variant="nav"
              icon={<Wallpaper size={18} color={colors.textMuted} />}
              label="Change wallpaper"
              keywords="system wallpaper"
              onPress={() =>
                void IntentLauncher.startActivityAsync(
                  "android.intent.action.SET_WALLPAPER",
                ).catch(() => {})
              }
            />
          ) : null}

            </>
          ) : null}

          {on("home") ? (
            <>
          <Row variant="header" label="Tiles" />
          <Row
            variant="toggle"
            icon={<Rows3 size={18} color={colors.textMuted} />}
            label="Use drawers"
            demo="drawers"
            description="Off, Tiles has only what you’ve pinned"
            keywords="drawers folders categories tiles pinned only"
            value={useDrawers}
            onValueChange={(on) => useUiStore.getState().setUseDrawers(on)}
          />
          <Row
            variant="nav"
            icon={<LayoutPanelLeft size={18} color={colors.textMuted} />}
            label="Drawer position"
            demo="home"
            keywords="align layout place drawers"
            value={DRAWER_POSITION_LABEL(drawerVertical, drawerHorizontal)}
            onPress={() => setSheet("drawerPosition")}
          />
          <Row
            variant="toggle"
            icon={<LayoutGrid size={18} color={colors.textMuted} />}
            label="Widgets match the theme"
            description="For widgets with Material You colours, on Android 14 and up"
            keywords="android widgets colour color theme material you dark light recolor"
            value={widgetsMatchTheme}
            onValueChange={(on) => useUiStore.getState().setWidgetsMatchTheme(on)}
          />
          <Row
            variant="nav"
            icon={<Rows3 size={18} color={colors.textMuted} />}
            label="How folders open"
            demo="folder"
            keywords="folder bubbles floating inline full screen fullscreen one ui open burst shelf pinned rearrange"
            value={FOLDER_OPEN_LABEL[folderOpen]}
            onPress={() => setSheet("folderOpen")}
          />
          <Row
            variant="nav"
            icon={<Wand2 size={18} color={colors.textMuted} />}
            label="Auto-categorise"
            keywords="drawers sort organise organize categories"
            onPress={() => setSheet("autoCategorise")}
          />
          <Row
            variant="toggle"
            icon={<ChevronsUp size={18} color={colors.textMuted} />}
            label="Always show pinned tiles"
            description="Off, you swipe up for them"
            demo="tuck"
            keywords="hide tuck away pinned apps swipe up tray dock"
            value={!hidePinnedTiles}
            onValueChange={(on) => setHidePinnedTiles(!on)}
          />
          {hidePinnedTiles ? (
            <Row
              variant="toggle"
              icon={<ChevronsUp size={18} color={colors.textMuted} />}
              label="Keep them out once pulled up"
              description="They stay up until you put them away"
              keywords="remember pull out drawer tray pinned tiles tuck state auto open close"
              value={rememberPullOut}
              onValueChange={(on) => useUiStore.getState().setRememberPullOut(on)}
            />
          ) : null}

            </>
          ) : null}

          {on("look") ? (
            <>
          <Row variant="header" label="Performance" />
          <Row
            variant="toggle"
            icon={<Sparkles size={18} color={colors.textMuted} />}
            label="Frosted surfaces"
            description="Blurs what’s behind tiles and cards. Needs a background from Leaf. Off is lighter on the phone"
            keywords="blur frost glass performance"
            value={blurEnabled}
            onValueChange={setBlurEnabled}
          />

            </>
          ) : null}

          {on("root") ? (
            <>
          <Row variant="header" label="Root" />
          <Row
            variant="toggle"
            icon={<Pin size={18} color={colors.textMuted} />}
            label="Keep pinned cards on screen"
            demo="strip"
            description="On every page, not just Tiles"
            keywords="pinned strip live root top"
            value={pinnedStripOnRoot}
            onValueChange={setPinnedStripOnRoot}
          />
          <Row
            variant="toggle"
            icon={<Rows3 size={18} color={colors.textMuted} />}
            label="Slim pinned cards"
            demo="strip"
            keywords="pinned strip compact small thin"
            value={slimPinned}
            onValueChange={(on) => useUiStore.getState().setSlimPinned(on)}
          />
          <Row
            variant="toggle"
            icon={<Rows3 size={18} color={colors.textMuted} />}
            label="Pinned cards in the Cards menu"
            demo="jump"
            description="The menu on Root’s left edge shows live info, not just names"
            keywords="cards menu jump flyout pinned strip list names root"
            value={jumpPinnedLook}
            onValueChange={(on) => useUiStore.getState().setJumpPinnedLook(on)}
          />
          <Row
            variant="toggle"
            icon={<Shrink size={18} color={colors.textMuted} />}
            label="Compact cards"
            demo="compact"
            keywords="root cards small smaller compact dense"
            value={compactCards}
            onValueChange={(on) => useUiStore.getState().setCompactCards(on)}
          />
          <Row
            variant="toggle"
            icon={<BellRing size={18} color={colors.textMuted} />}
            label="Live notifications for running cards"
            demo="shade"
            description="Timers, flights and games show in Android’s notifications too"
            keywords="live update notification ongoing timer flight sports"
            value={ownLiveUpdates}
            onValueChange={(on) => useUiStore.getState().setOwnLiveUpdates(on)}
          />
          <Row
            variant="toggle"
            icon={<Pin size={18} color={colors.textMuted} />}
            label="Show pinned widgets in Root"
            description="As full cards, as well as in the strip"
            value={showPinnedInRoot}
            onValueChange={setShowPinnedInRoot}
          />
          <Row
            variant="toggle"
            icon={<RadioIcon size={18} color={colors.textMuted} />}
            label="Automatically pin live notifications"
            demo="live"
            description="Music, downloads, timers and rides show at the top of Tiles"
            keywords="live notification media music pinned"
            value={autoPinLive}
            onValueChange={setAutoPinLive}
          />
          <Row
            variant="toggle"
            icon={<RadioIcon size={18} color={colors.textMuted} />}
            label="Progress bars as live notifications"
            description="Downloads, uploads and the like show on the Live card"
            keywords="live notification progress bar download upload"
            value={progressAsLive}
            onValueChange={(on) => useUiStore.getState().setProgressAsLive(on)}
          />
          <Row
            variant="nav"
            icon={<EyeOff size={18} color={colors.textMuted} />}
            label="Hidden from Live"
            keywords="live notification hide"
            value={liveHiddenCount === 0 ? "None" : String(liveHiddenCount)}
            onPress={() => setSheet("liveHidden")}
          />
            </>
          ) : null}

          {on("cards") ? (
            <>
          <Row variant="header" label="Cards" />
          <Row
            variant="nav"
            icon={<Layers size={18} color={colors.textMuted} />}
            label="Manage cards"
            keywords="cards settings manage all widgets configure position name"
            value={String(rootCards.length)}
            onPress={() => goTo("manage")}
          />
          <Row
            variant="nav"
            icon={<KeyRound size={18} color={colors.textMuted} />}
            label="Connections"
            description="Your keys for Google Maps, TomTom, TMDB and YouTube"
            keywords="api key keys google maps tomtom tmdb youtube traffic popcorn commute transtrack services"
            value={
              connectedCount === 0
                ? "None"
                : `${connectedCount} of ${SERVICES.length}`
            }
            onPress={() => setSheet("connections")}
          />

          <Row
            variant="nav"
            icon={<ListChecks size={18} color={colors.textMuted} />}
            label="Cards"
            description="Choose which ones Leaf offers"
            keywords="cards widgets enable disable hide show turn on off toggle root"
            value={disabledCards === 0 ? "All on" : `${disabledCards} off`}
            onPress={() => useRootSheetStore.getState().setCardsOpen(true)}
          />
          <Row
            variant="nav"
            icon={<AppWindow size={18} color={colors.textMuted} />}
            label="App cards"
            description="From your other apps. Each is off until you trust it"
            keywords="app cards external other apps trust permission third party"
            value={cardApps === 0 ? "None" : `${cardApps} app${cardApps === 1 ? "" : "s"}`}
            onPress={() => setSheet("appCards")}
          />
          <Row
            variant="nav"
            icon={<Package size={18} color={colors.textMuted} />}
            label="Card packs"
            description="Cards from a file, kept on this phone"
            keywords="card pack packs xml zip import file paste local code permissions ai"
            value={cardPacks === 0 ? "None" : `${cardPacks} pack${cardPacks === 1 ? "" : "s"}`}
            onPress={() => setSheet("cardPacks")}
          />
          {remoteOn ? (
            <Row
              variant="nav"
              icon={<Globe size={18} color={colors.textMuted} />}
              label="Remote cards"
              description="From a server, by its address"
              keywords="remote cards server url address add external xml"
              value={remoteServers === 0 ? "None" : `${remoteServers} server${remoteServers === 1 ? "" : "s"}`}
              onPress={() => setSheet("remoteCards")}
            />
          ) : null}

          <Row
            variant="nav"
            icon={<Database size={18} color={colors.textMuted} />}
            label="Card data"
            description="See and clear what your cards have saved"
            keywords="card data storage saved notes todo watched clear erase delete forget reset privacy"
            value={cardDataCount === 0 ? "None" : `${cardDataCount} card${cardDataCount === 1 ? "" : "s"}`}
            onPress={() => setSheet("cardData")}
          />

          <Row
            variant="nav"
            icon={<Power size={18} color={colors.textMuted} />}
            label="Switch idle cards off"
            description="Saves battery. They keep their place, and come back when you expand them"
            keywords="idle pause deactivate battery polling requests auto off cards"
            value={idleLabel(pauseIdleMinutes)}
            onPress={() => setSheet("pauseIdle")}
          />
          {pauseIdleMinutes > 0 ? (
            <>
              <Row
                variant="nav"
                icon={<Power size={18} color={colors.textMuted} />}
                label="Cards that sleep"
                description="The rest stay awake"
                keywords="sleep idle pause which cards choose commute transtrack traffic gps weather"
                value={`${sleepTypeCount} card${sleepTypeCount === 1 ? "" : "s"}`}
                onPress={() => setSheet("sleepCards")}
              />
              <Row
                variant="nav"
                icon={<Clock size={18} color={colors.textMuted} />}
                label="Turn them back on at"
                description="Ones you switched off yourself stay off"
                keywords="schedule wake reactivate morning time"
                value={wakeLabel(wakeAtMinutes)}
                onPress={() => pickWakeTime(wakeAtMinutes)}
              />
              {wakeAtMinutes >= 0 ? (
                <Row
                  variant="nav"
                  label="Don't wake them on a schedule"
                  keywords="schedule wake clear off none"
                  onPress={() => useUiStore.getState().setWakeAtMinutes(-1)}
                />
              ) : null}
            </>
          ) : null}

            </>
          ) : null}

          {on("look") ? (
            <>
          <Row variant="header" label="Feel" />
          <Row
            variant="nav"
            icon={<Vibrate size={18} color={colors.textMuted} />}
            label="Haptics"
            keywords="vibration strength"
            value={
              hapticStrength === 0
                ? "Off"
                : `${Math.round(hapticStrength * 100)}%`
            }
            onPress={() => setSheet("haptics")}
          />

          <Row variant="header" label="Icons" />
          <Row
            variant="nav"
            icon={<Shapes size={18} color={colors.textMuted} />}
            label="Icon style"
            keywords="app icons line art system"
            value={ICON_SOURCE_LABEL[iconSource]}
            onPress={() => setSheet("iconSource")}
          />
          <Row
            variant="nav"
            icon={<Layers size={18} color={colors.textMuted} />}
            label="Icon packs"
            description={
              iconSource === "iconpack"
                ? undefined
                : "Picking one switches Icon style to Icon packs"
            }
            value={
              selectedPackCount === 0 ? "None" : `${selectedPackCount} selected`
            }
            onPress={() => setSheet("iconPacks")}
          />

            </>
          ) : null}

          {on("manage") ? (
            <View style={styles.manage}>
              {rootCards.length === 0 ? (
                <Text style={[styles.manageEmpty, { fontFamily: fonts.regular, color: colors.textFaint }]}>
                  No cards on Root yet. Add one from Root’s chip row.
                </Text>
              ) : (
                rootCards.map((card) => (
                  <Surface key={card.id} material="card" radius={22} style={styles.manageCard}>
                    <CardSettingsPane card={card} />
                  </Surface>
                ))
              )}
            </View>
          ) : null}

          {on("apps") ? (
            <>
          <Row variant="header" label="Apps" />
          <Row
            variant="nav"
            icon={<EyeOff size={18} color={colors.textMuted} />}
            label="Hidden apps"
            keywords="hide"
            value={hiddenCount === 0 ? "None" : String(hiddenCount)}
            onPress={() => setSheet("hidden")}
          />
          <Row
            variant="toggle"
            icon={<Search size={18} color={colors.textMuted} />}
            label="Find hidden apps in search"
            description="Searching by name still finds them"
            keywords="hidden search show"
            value={searchHiddenApps}
            onValueChange={(on) =>
              useUiStore.getState().setSearchHiddenApps(on)
            }
          />
          <Row
            variant="toggle"
            icon={<Search size={18} color={colors.textMuted} />}
            label="Find hidden apps’ shortcuts"
            description="Such as a new chat or an incognito tab"
            keywords="hidden search shortcuts"
            value={searchHiddenShortcuts}
            onValueChange={(on) =>
              useUiStore.getState().setSearchHiddenShortcuts(on)
            }
          />

          <Row variant="header" label="Access" />
          <Row
            variant="nav"
            icon={
              <Timer
                size={18}
                color={usageAccessGranted ? colors.accent : colors.textMuted}
              />
            }
            label="Usage access"
            keywords="usage screen time"
            value={usageAccessGranted ? "Granted" : "Grant"}
            onPress={openUsageAccessSettings}
          />
          <Row
            variant="nav"
            icon={
              <BellRing
                size={18}
                color={
                  notificationAccessGranted ? colors.accent : colors.textMuted
                }
              />
            }
            label="Notification access"
            keywords="notifications badges dots"
            value={notificationAccessGranted ? "Granted" : "Grant"}
            onPress={openNotificationAccessSettings}
          />
          <Row
            variant="nav"
            icon={
              <KeyRound
                size={18}
                color={smsAccessGranted ? colors.accent : colors.textMuted}
              />
            }
            label="Text messages (for codes)"
            description="Optional. Android hides verification codes from notifications"
            keywords="sms text messages codes otp verification permission bank"
            value={smsAccessGranted ? "Granted" : "Grant"}
            onPress={() => {
              if (smsAccessGranted) void Linking.openSettings();
              else void enableSmsCodes().then(refreshAccessStatus);
            }}
          />

            </>
          ) : null}

          {on("glance") ? (
            <>
          <Row variant="header" label="At a Glance" />
          <Row
            variant="toggle"
            icon={<Layers size={18} color={colors.textMuted} />}
            label="At a Glance card on Tiles"
            demo="glance"
            keywords="at a glance messages strip card tiles home slim notification reply chat"
            value={messageStrip}
            onValueChange={(on) => useUiStore.getState().setMessageStrip(on)}
          />
          <Row
            variant="nav"
            icon={<ChevronsDown size={18} color={colors.textMuted} />}
            label="Swipe down on Tiles"
            demo="pull"
            description="For everything At a Glance has"
            keywords="at a glance pull down list messages conversations all gesture"
            onPress={() => {
              setSettingsQuery("");
              goTo("glance");
              setDemo("pull");
            }}
          />
          <Row variant="header" label="What shows up" />
          {GLANCE_SOURCES.filter((source) => source.id === "remote" ? remoteOn || cardApps > 0 : source.id !== "desk" || deskPaired).map((source) => (
            <Row
              key={source.id}
              variant="toggle"
              icon={<source.Icon size={18} color={colors.textMuted} />}
              label={source.label}
              description={source.description}
              keywords={`at a glance ${source.label}`}
              value={source.id === 'live' ? liveInGlance && !glanceOff.includes('live') : source.id === 'media' ? mediaInGlance && !glanceOff.includes('media') : !glanceOff.includes(source.id)}
              onValueChange={(on) => {
                if (source.id !== 'live' && source.id !== 'media') return useUiStore.getState().toggleGlance(source.id);
                // Live notifications (they move here from Root) and Now playing are opt-in; on also makes sure the source is not switched off.
                if (source.id === 'live') useUiStore.getState().setLiveInGlance(on);
                else useUiStore.getState().setMediaInGlance(on);
                if (on && glanceOff.includes(source.id)) useUiStore.getState().toggleGlance(source.id);
              }}
            />
          ))}
          <Row
            variant="toggle"
            icon={<KeyRound size={18} color={colors.textMuted} />}
            label="Read codes from texts"
            description="Android hides them from notifications. Only the code is kept, for ten minutes"
            keywords="at a glance verification codes sms text message otp bank westpac sensitive hidden permission"
            value={smsCodes}
            onValueChange={(on) => {
              if (on) return void enableSmsCodes();
              useUiStore.getState().setSmsCodes(false);
              setSmsCodes(false);
            }}
          />
          <Row
            variant="nav"
            icon={<Layers size={18} color={colors.textMuted} />}
            label="Choose apps"
            description="Whose notifications Other apps shows, like your bank’s"
            keywords="at a glance apps forward service alerts notifications"
            value={glanceApps.length === 0 ? "None" : String(glanceApps.length)}
            onPress={() => setSheet("glanceApps")}
          />
          <Row
            variant="toggle"
            icon={<MessageCircle size={18} color={colors.textMuted} />}
            label="Cheeky empty lines"
            description="Jokes at your expense when there’s nothing to show"
            keywords="messages empty no messages jokes funny cheeky humour"
            value={cheekyEmpty}
            onValueChange={(on) => useUiStore.getState().setCheekyEmpty(on)}
          />
            </>
          ) : null}

          {on("backup") ? (
            <>
          <Row variant="header" label="Backup" />
          <Row
            variant="nav"
            icon={<Download size={18} color={colors.textMuted} />}
            label="Back up to a file"
            keywords="backup export save file"
            onPress={confirmBackup}
          />
          <Row
            variant="nav"
            icon={<Upload size={18} color={colors.textMuted} />}
            label="Restore from a file"
            description="Replaces your setup with a backup, then restarts Leaf"
            keywords="restore import backup file"
            onPress={confirmRestore}
          />

          <Row variant="header" label="Advanced" />
          <Row
            variant="toggle"
            icon={<ScrollText size={18} color={colors.textMuted} />}
            label="Connection log"
            description="Notes every request Leaf makes. It stays on this phone, with keys hidden"
            keywords="connection log requests network debug api http status polling endpoint advanced"
            value={connectionLog}
            onValueChange={(on) => useUiStore.getState().setConnectionLog(on)}
          />
          <Row
            variant="nav"
            icon={<ScrollText size={18} color={colors.textMuted} />}
            label="View the connection log"
            keywords="connection log requests view summary filter service purpose debug"
            value={connectionLog ? "On" : "Off"}
            onPress={() => setSheet("connectionLog")}
          />
          <Row
            variant="toggle"
            icon={<Globe size={18} color={colors.textMuted} />}
            label="Remote cards"
            description="Cards from a server. Add them in Cards & data"
            keywords="remote cards server url external xml advanced developer"
            value={remoteOn}
            onValueChange={(on) => (on ? confirmRemoteCards() : useRemoteStore.getState().setEnabled(false))}
          />
          {remoteOn ? (
            <Row
              variant="toggle"
              icon={<LockOpen size={18} color={colors.textMuted} />}
              label="Allow http"
              description="Remote cards from an http address on your home network or Tailscale"
              keywords="remote cards http insecure local ip lan tailscale server advanced"
              value={remoteHttp}
              onValueChange={(on) => (on ? confirmRemoteHttp() : useRemoteStore.getState().setAllowHttp(false))}
            />
          ) : null}

            </>
          ) : null}

          {on("assistant") ? (
            <>
          <Row variant="header" label="Leaf Assistant" />
          <Row
            variant="toggle"
            icon={<Sparkles size={18} color={colors.textMuted} />}
            label="Leaf Assistant"
            description="Matches your words to a fixed list of things it can do, on this phone. It isn’t an AI chatbot"
            demo="assistant"
            keywords="assistant ask questions voice help cards next train shopping list leaf ai llm"
            value={assistantOn}
            onValueChange={(on) => useAssistantStore.getState().setEnabled(on)}
          />
          {assistantOn ? (
            <>
              <Row
                variant="nav"
                icon={<Sparkles size={18} color={colors.textMuted} />}
                label="Ask Leaf Assistant"
                keywords="assistant try ask question"
                onPress={() => useAssistantSheet.getState().show()}
              />
              <Row
                variant="nav"
                icon={<Sparkles size={18} color={colors.textMuted} />}
                label="Pull down to ask"
            demo="assistant"
                keywords="assistant pull down swipe camera blob gesture invoke"
                value={PULL_DOWN_OPTIONS.find((o) => o.value === assistantPullDown)?.label ?? "Off"}
                onPress={() => setSheet("pullDown")}
              />
              <Row
                variant="toggle"
                icon={<Sparkles size={18} color={colors.textMuted} />}
                label="Use it for Root’s search"
                description="Answers as you type. Commands like “timer 5m” still work"
                keywords="assistant replace root search bar command line instead"
                value={assistantSearch}
                onValueChange={(on) => useAssistantStore.getState().setReplaceSearch(on)}
              />
              <Row
                variant="toggle"
                icon={<Sparkles size={18} color={colors.textMuted} />}
                label="Look things up without a card"
                description="“Weather in Nairobi” works without a Weather card. It goes online, only when you press go"
                keywords="assistant temporary lookup without card resolve missing traffic weather commute nairobi"
                value={assistantTemp}
                onValueChange={(on) => useAssistantStore.getState().setTempCards(on)}
              />
              <Row
                variant="toggle"
                icon={<Sparkles size={18} color={colors.textMuted} />}
                label="Use cards that aren’t on Root"
                description="Such as the stations or stocks they left saved on this phone. Clear them in Cards & data → Card data"
                keywords="assistant cards not on root deleted saved data archive remembered privacy card data erase"
                value={assistantDeleted}
                onValueChange={(on) => useAssistantStore.getState().setUseDeleted(on)}
              />
              <Row
                variant="toggle"
                icon={<Sparkles size={18} color={colors.textMuted} />}
                label="Speak answers to voice questions"
                description="Your voice stays on this phone. Needs Android 13 and an offline speech pack"
                keywords="assistant voice speak talk microphone mic listen speech text to speech read aloud"
                value={assistantSpeaks}
                onValueChange={(on) => useAssistantStore.getState().setSpeakReplies(on)}
              />
              <Row
                variant="toggle"
                icon={<Sparkles size={18} color={colors.textMuted} />}
                label="Embedding model"
                description={embeddingDescription}
                keywords="assistant embedding model understand phrasing wording tick off shopping list smarter on device"
                value={assistantEmbedding}
                onValueChange={switchEmbedding}
              />
              <Row
                variant="toggle"
                icon={<Ban size={18} color={colors.textMuted} />}
                label="Search the web"
                description="For questions your cards can’t answer. It goes online, only when you press go, and says where the answer came from"
                keywords="assistant search stuff duckduckgo web random questions answer anything lookup untrusted"
                value={assistantAnything}
                onValueChange={(on) => useAssistantStore.getState().setAnswerAnything(on)}
              />
              <Row
                variant="toggle"
                icon={<Ban size={18} color={colors.textMuted} />}
                label="Say no when it’s stuck"
                description={
                  noCardOn
                    ? "A creative “no” from the No card. It goes online (naas.isalman.dev)"
                    : "Needs the No card, which is switched off (Leaf → Cards)"
                }
                keywords="naas no card unknown unresolved fallback assistant"
                value={naasChosen && noCardOn}
                onValueChange={(on) => {
                  if (on && !noCardOn) return toast("Switch the No card on first (Leaf → Cards)");
                  useAssistantStore.getState().setNaas(on);
                }}
              />
            </>
          ) : null}

            </>
          ) : null}

          {on("about") ? (
            <>
          <Row variant="header" label="Leaf" />
          <Row
            variant="nav"
            icon={<History size={18} color={colors.textMuted} />}
            label="What’s new"
            keywords="changelog whats new updates release notes versions history changes"
            onPress={() => useChangelogStore.getState().setOpen(true)}
          />
          <Row
            variant="nav"
            icon={<Download size={18} color={colors.textMuted} />}
            label="Updates"
            value={!LEAF_UPDATES ? "Updates disabled" : newLeaf ? `${newLeaf.version} is out` : thisVersion}
            keywords="update version upgrade newest latest download github check"
            onPress={() => useUpdateSheet.getState().setOpen(true)}
          />
          <Row
            variant="nav"
            icon={<Compass size={18} color={colors.textMuted} />}
            label="Take the tour"
            keywords="tour features overview guide help tips walkthrough gestures"
            onPress={() => router.push("/tour")}
          />
          <Row
            variant="nav"
            icon={<Sparkles size={18} color={colors.textMuted} />}
            label="Set Leaf up again"
            keywords="overview onboarding setup tour intro welcome walkthrough"
            onPress={() => router.push("/onboarding")}
          />
          <Row
            variant="nav"
            icon={<HeartHandshake size={18} color={colors.textMuted} />}
            label="Credits"
            keywords="credits thanks licences licenses attribution icons photos unsplash fonts open source"
            onPress={() => useCreditsStore.getState().setOpen(true)}
          />
          <Row
            variant="toggle"
            icon={<Clapperboard size={18} color={colors.textMuted} />}
            label="Demo mode"
            description="Made-up messages, parcels, timers and phone use, for screenshots. A restart switches it off"
            keywords="demo recording screenshot fake data video presentation"
            value={demoMode}
            onValueChange={setDemoMode}
          />
          <Row
            variant="nav"
            icon={<RotateCcw size={18} color={colors.textMuted} />}
            label="Restart Leaf"
            keywords="restart reload refresh"
            onPress={confirmRestart}
          />
            </>
          ) : null}
        </Animated.ScrollView>
      </DemoContext.Provider>
      </SettingsSearchContext.Provider>

      <OptionSheet
        visible={sheet === "pauseIdle"}
        onClose={closeSheet}
        title="Switch idle cards off"
        options={PAUSE_IDLE_OPTIONS}
        selected={String(pauseIdleMinutes)}
        onSelect={(value) => useUiStore.getState().setPauseIdleMinutes(Number(value))}
      />
      <SleepCardsSheet visible={sheet === "sleepCards"} onClose={closeSheet} />
      <ConnectionLogSheet visible={sheet === "connectionLog"} onClose={closeSheet} />
      <OptionSheet
        visible={sheet === "pullDown"}
        onClose={closeSheet}
        title="Pull down to ask"
        demo="assistant"
        options={PULL_DOWN_OPTIONS}
        selected={assistantPullDown}
        onSelect={(mode) => useAssistantStore.getState().setPullDownMode(mode)}
      />
      <OptionSheet
        visible={sheet === "theme"}
        onClose={closeSheet}
        title="Theme"
        demo="home"
        options={themeOptions}
        selected={theme}
        onSelect={setTheme}
      />
      <OptionSheet
        visible={sheet === "accentTone"}
        onClose={closeSheet}
        title="Accent theme"
        demo="home"
        options={ACCENT_TONE_OPTIONS}
        selected={accentTone}
        onSelect={(value) => useUiStore.getState().setAccentTone(value)}
      />
      <OptionSheet
        visible={sheet === "surface"}
        onClose={closeSheet}
        title="Surface style"
        demo="home"
        options={SURFACE_OPTIONS}
        selected={surfaceStyle}
        onSelect={setSurfaceStyle}
      />
      <OptionSheet
        visible={sheet === "folderOpen"}
        onClose={closeSheet}
        title="How folders open"
        demo="folder"
        options={FOLDER_OPEN_OPTIONS}
        selected={folderOpen}
        onSelect={(value) => useUiStore.getState().setFolderOpen(value)}
      />
      <OptionSheet
        visible={sheet === "font"}
        onClose={closeSheet}
        title="Font"
        demo="home"
        options={fontOptions}
        selected={fontFamily}
        onSelect={setFontFamily}
      />
      <OptionSheet
        visible={sheet === "iconSource"}
        onClose={closeSheet}
        title="Icon style"
        demo="home"
        options={ICON_SOURCE_OPTIONS}
        selected={iconSource}
        onSelect={(source) => {
          setIconSource(source);
          // Choosing packs with none picked yet goes straight on to picking them.
          if (
            source === "iconpack" &&
            useIconPackStore.getState().selectedPacks.length === 0
          )
            nextSheet.current = "iconPacks";
        }}
      />
      <AccentSheet visible={sheet === "accent"} onClose={closeSheet} />
      <IconPackSheet visible={sheet === "iconPacks"} onClose={closeSheet} />
      <HiddenAppsSheet visible={sheet === "hidden"} onClose={closeSheet} />
      <HiddenAppsSheet
        visible={sheet === "glanceApps"}
        onClose={closeSheet}
        picker={{
          title: "Apps for At a Glance",
          hint: glanceApps.length === 0 ? "None chosen." : `${glanceApps.length} chosen. Their notifications show in At a Glance.`,
          selected: glanceApps,
          toggle: (pkg) => useUiStore.getState().toggleGlanceApp(pkg),
        }}
      />
      <BackgroundSheet visible={sheet === "background"} onClose={closeSheet} />
      <HapticsSheet visible={sheet === "haptics"} onClose={closeSheet} />
      <AutoCategoriseSheet
        visible={sheet === "autoCategorise"}
        onClose={closeSheet}
      />
      <LiveHiddenSheet visible={sheet === "liveHidden"} onClose={closeSheet} />
      <DrawerPositionSheet
        visible={sheet === "drawerPosition"}
        onClose={closeSheet}
      />
      <ConnectionsSheet
        visible={sheet === "connections"}
        onClose={closeSheet}
      />
      <CardDataSheet visible={sheet === "cardData"} onClose={closeSheet} />
      <AppCardsSheet visible={sheet === "appCards"} onClose={closeSheet} />
      <RemoteCardsSheet visible={sheet === "remoteCards"} onClose={closeSheet} />
      <CardPacksSheet visible={sheet === "cardPacks"} onClose={closeSheet} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: 20,
    paddingRight: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  title: {
    fontSize: 34,
    flex: 1,
    marginLeft: 4,
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  stage: {
    marginTop: 8,
  },
  aside: {
    opacity: 0,
  },
  manage: {
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 14,
  },
  manageCard: {
    padding: 16,
  },
  manageEmpty: {
    fontSize: 14,
    paddingHorizontal: 4,
  },
  swatch: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
});
