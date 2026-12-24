import * as Application from "expo-application";
import * as IntentLauncher from "expo-intent-launcher";
import { router } from "expo-router";
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronsUp,
  Clock,
  Home,
  Leaf as LeafGlyph,
  Sparkles,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { RNLauncherKitHelper } from "react-native-launcher-kit";
import Animated, {
  Easing,
  FadeOut,
  Keyframe,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAssistantNote } from "@/assistant/AssistantSheet";
import { AssistantTour } from "@/assistant/AssistantTour";
import { useAssistantStore } from "@/assistant/store";
import { AccentGrid } from "@/components/settings/AccentSheet";
import { BackgroundPicker } from "@/components/settings/BackgroundSheet";
import { DrawerPositionGrid } from "@/components/settings/DrawerPositionSheet";
import { CATEGORY_PRESETS, type DrawerCategory } from "@/consts/appCategories";
import { DRAWER_ICONS } from "@/consts/drawerIcons";
import {
  FONT_FAMILY_LABEL,
  FONT_FAMILY_ORDER,
  FONT_WEIGHTS,
} from "@/consts/fonts";
import { confirmRestore } from "@/data/backup";
import { useTilesStore } from "@/data/tilesStore";
import { useUiStore } from "@/data/uiStore";
import { useColors } from "@/hooks/useColors";
import { useFontFamily } from "@/hooks/useFontFamily";
import { useVisibleApps } from "@/hooks/useVisibleApps";
import { hasNotificationAccess } from "@/native/notifications";
import { hasUsageAccess } from "@/native/usageStats";
import { SLIDES, TourSlide } from "@/components/TourSlide";
import { PressableSurface, Surface, SurfaceFill } from "@/ui/Surface";
import { applyCategories, planCategories } from "@/utils/categorize";
import { haptics } from "@/utils/haptics";

const APP_NAME = "Leaf";

type SetupId =
  | "background"
  | "accent"
  | "font"
  | "drawers"
  | "position"
  | "assistant"
  | "permissions"
  | "thanks";
type StepId = "hey" | `tour:${string}` | SetupId;

/**
 * How Leaf works, from the same slides as Settings -> Take the tour. The look and the assistant are left out: the
 * setup steps after these do those for real.
 */
const LEARN = SLIDES.filter((slide) => slide.id !== "look" && slide.id !== "assistant");
const SETUP: SetupId[] = [
  "background",
  "accent",
  "font",
  "drawers",
  "position",
  "assistant",
  "permissions",
  "thanks",
];
const STEPS: StepId[] = ["hey", ...LEARN.map((slide): StepId => `tour:${slide.id}`), ...SETUP];

const phaseOf = (id: StepId) => (id === "hey" ? "hey" : id.startsWith("tour:") ? "learn" : "setup");

/** Each step slides in from the side it's coming from. */
const enterFrom = (dir: 1 | -1) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ translateX: dir * 40 }] },
    100: {
      opacity: 1,
      transform: [{ translateX: 0 }],
      easing: Easing.out(Easing.cubic),
    },
  }).duration(280);

/**
 * First run: hello, a tour of how Leaf works (skippable), then the setup. The setup is the look (background, accent, font), the
 * drawers (preset categories or "I'll make my own"), where they sit and
 * whether pinned tiles tuck away, the permissions and home-app switch - and
 * home. Every setup choice applies live (the background shows through behind), and
 * all of it lives in Settings afterwards.
 */
export default function Onboarding() {
  const colors = useColors();
  const fonts = useFontFamily();
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [categories, setCategories] = useState<Set<DrawerCategory> | "mine">(
    () => new Set(CATEGORY_PRESETS.map((p) => p.id)),
  );
  const step = STEPS[index];
  const tourSlide = LEARN.find((slide) => `tour:${slide.id}` === step);
  const apps = useVisibleApps();

  const go = useCallback(
    (by: 1 | -1) => {
      const next = index + by;
      if (next < 0 || next >= STEPS.length) return;
      // Leaving the drawer step: make the chosen drawers (once - reuses any by name).
      if (
        step === "drawers" &&
        by === 1 &&
        categories !== "mine" &&
        categories.size > 0
      ) {
        applyCategories(
          planCategories(apps, useTilesStore.getState().drawers, false),
          categories,
        );
      }
      haptics.step();
      setDir(by);
      setIndex(next);
    },
    [index, step, categories, apps],
  );

  // Straight to the setup, past the tour.
  const skipTour = useCallback(() => {
    haptics.step();
    setDir(1);
    setIndex(STEPS.indexOf("background"));
  }, []);

  // Back steps back, until the first step. Registered once per step (not each time the app list refreshes), or it would
  // jump ahead of an open sheet's own Back.
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (index === 0) return false;
      goRef.current(-1);
      return true;
    });
    return () => sub.remove();
  }, [index]);

  const finish = () => {
    haptics.success();
    useUiStore.getState().setOnboarded(true);
    // The update prompt is for people coming from an older Leaf; this setup has just covered it.
    useUiStore.getState().setSettingsTourSeen(true);
    // The home-app switch (permissions step) is still on: the picker opens once home appears.
    // Replayed from Settings, home is still underneath: go back to it rather than mounting a second one.
    if (router.canDismiss()) router.dismissAll();
    else router.replace("/");
  };

  const last = index === STEPS.length - 1;

  return (
    <View style={styles.fill}>
      {/* Frosted over whatever background you pick, so each choice shows through. */}
      <SurfaceFill material="card" />
      <SafeAreaView style={styles.fill} edges={["top", "bottom"]}>
        <View style={styles.top}>
          <Progress index={index} />
          {phaseOf(step) === "learn" ? (
            <Pressable onPress={skipTour} hitSlop={12} style={styles.skip}>
              <Text style={[styles.skipLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Skip tour</Text>
            </Pressable>
          ) : null}
        </View>

        <Animated.View
          key={step}
          entering={enterFrom(dir)}
          exiting={FadeOut.duration(120)}
          style={styles.fill}
        >
          <ScrollView
            contentContainerStyle={styles.page}
            showsVerticalScrollIndicator={false}
          >
            {step === "hey" ? <Hey onSkip={skipTour} /> : null}
            {tourSlide ? <TourSlide slide={tourSlide} /> : null}
            {step === "background" ? (
              <Step title="Pick a background" sub="">
                <View style={styles.bleed}>
                  <BackgroundPicker />
                </View>
              </Step>
            ) : null}
            {step === "accent" ? (
              <Step title="Choose your accent colour" sub="">
                <AccentGrid />
              </Step>
            ) : null}
            {step === "font" ? (
              <Step title="And a font" sub="">
                <FontList />
              </Step>
            ) : null}
            {step === "drawers" ? (
              <Step
                title="Set up drawers"
                sub="Drawers group your apps on the home screen. Start with some, or build your own."
              >
                <DrawerChoices value={categories} onChange={setCategories} />
              </Step>
            ) : null}
            {step === "position" ? (
              <Step
                title="Where do they go?"
                sub="Pick where your drawers sit on the home screen."
              >
                <DrawerPositionGrid />
                <TuckToggle />
              </Step>
            ) : null}
            {step === "assistant" ? (
              <Step
                title="Meet Leaf Assistant"
                sub="Ask your cards a question - “when’s my next train?”, “what’s on my shopping list?” - and it answers, or jumps to the card. Turn it on for a quick tour."
              >
                <AssistantChoice />
              </Step>
            ) : null}
            {step === "permissions" ? (
              <Step
                title="A few permissions"
                sub="Each one switches on a feature. Skip any you don’t want."
              >
                <Permissions />
              </Step>
            ) : null}
            {step === "thanks" ? <Thanks /> : null}
          </ScrollView>
        </Animated.View>

        <View style={styles.footer}>
          {index > 0 && !last ? (
            <Pressable onPress={() => go(-1)} hitSlop={12} style={styles.back}>
              <ArrowLeft size={18} color={colors.textMuted} />
              <Text
                style={[
                  styles.backLabel,
                  { color: colors.textMuted, fontFamily: fonts.medium },
                ]}
              >
                Back
              </Text>
            </Pressable>
          ) : (
            <View />
          )}
          <PressableSurface
            material="accent"
            radius={26}
            style={styles.next}
            onPress={last ? finish : () => go(1)}
          >
            <Text
              style={[
                styles.nextLabel,
                { color: colors.accentInk, fontFamily: fonts.bold },
              ]}
            >
              {step === "hey"
                ? "Show me around"
                : step === STEPS[LEARN.length]
                  ? "Set it up"
                  : last
                  ? "Take me home"
                  : step === "permissions"
                    ? "Done"
                    : "Next"}
            </Text>
          </PressableSurface>
        </View>
      </SafeAreaView>
    </View>
  );
}

/** A dash per step; the current one stretches out in the accent. */
function Progress({ index }: { index: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const phase = phaseOf(STEPS[index]);
  const ids = STEPS.map((id, i) => ({ id, i })).filter(({ id }) => phaseOf(id) === phase);
  return (
    <View style={styles.progressWrap}>
      <View style={styles.progress}>
        {ids.map(({ id, i }) => (
          <ProgressDash key={id} state={i < index ? "done" : i === index ? "now" : "todo"} />
        ))}
      </View>
      {phase === "hey" ? null : (
        <Text style={[styles.phase, { color: colors.textFaint, fontFamily: fonts.medium }]}>
          {phase === "learn" ? "How Leaf works" : "Set it up"}
        </Text>
      )}
    </View>
  );
}

function ProgressDash({ state }: { state: "done" | "now" | "todo" }) {
  const colors = useColors();
  const style = useAnimatedStyle(() => ({
    width: withTiming(state === "now" ? 28 : 8, { duration: 240 }),
    backgroundColor: state === "todo" ? colors.borderStrong : colors.accent,
    opacity: withTiming(state === "done" ? 0.5 : 1, { duration: 240 }),
  }));
  return <Animated.View style={[styles.dash, style]} />;
}

function Step({
  title,
  sub,
  children,
}: {
  title: string;
  sub: string;
  children: React.ReactNode;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.step}>
      <Text
        style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }]}
      >
        {title}
      </Text>
      <Text
        style={[
          styles.sub,
          { color: colors.textMuted, fontFamily: fonts.regular },
        ]}
      >
        {sub}
      </Text>
      <View style={styles.stepBody}>{children}</View>
    </View>
  );
}

function Hey({ onSkip }: { onSkip: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.hero}>
      <View style={[styles.leaf, { backgroundColor: colors.text }]}>
        <LeafGlyph size={34} color={colors.backgroundSolid} strokeWidth={2.2} />
      </View>
      <Text
        style={[
          styles.heroTitle,
          { color: colors.text, fontFamily: fonts.heavy },
        ]}
      >
        Hey.
      </Text>
      <Text
        style={[
          styles.heroSub,
          { color: colors.textMuted, fontFamily: fonts.regular },
        ]}
      >
        Welcome to {APP_NAME}. A quick look at how it works, then set it up your
        way - a few minutes, and everything can be changed later.
      </Text>
      <Pressable
        onPress={() => {
          haptics.step();
          confirmRestore();
        }}
        hitSlop={10}
        style={styles.restore}
      >
        <Text
          style={[
            styles.restoreLabel,
            { color: colors.textMuted, fontFamily: fonts.regular },
          ]}
        >
          Have a Leaf backup?{" "}
          <Text style={{ color: colors.accent, fontFamily: fonts.semibold }}>
            Restore it
          </Text>
        </Text>
      </Pressable>
      <Pressable onPress={onSkip} hitSlop={10} style={styles.restore}>
        <Text style={[styles.restoreLabel, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          Know your way around?{" "}
          <Text style={{ color: colors.accent, fontFamily: fonts.semibold }}>Skip to setup</Text>
        </Text>
      </Pressable>
    </View>
  );
}

function FontList() {
  const current = useUiStore((state) => state.fontFamily);
  const setFont = useUiStore((state) => state.setFontFamily);
  const colors = useColors();
  return (
    <View style={styles.list}>
      {FONT_FAMILY_ORDER.map((id) => {
        const selected = id === current;
        return (
          <PressableSurface
            key={id}
            material={selected ? "accent" : "inset"}
            radius={18}
            style={styles.fontRow}
            onPress={() => {
              haptics.step();
              setFont(id);
            }}
          >
            <Text
              style={[
                styles.fontSample,
                {
                  color: selected ? colors.accentInk : colors.text,
                  fontFamily: FONT_WEIGHTS[id].heavy,
                },
              ]}
            >
              Aa
            </Text>
            <Text
              style={[
                styles.fontName,
                {
                  color: selected ? colors.accentInk : colors.text,
                  fontFamily: FONT_WEIGHTS[id].medium,
                },
              ]}
            >
              {FONT_FAMILY_LABEL[id]}
            </Text>
            {selected ? (
              <Check size={18} color={colors.accentInk} strokeWidth={3} />
            ) : null}
          </PressableSurface>
        );
      })}
    </View>
  );
}

function DrawerChoices({
  value,
  onChange,
}: {
  value: Set<DrawerCategory> | "mine";
  onChange: (value: Set<DrawerCategory> | "mine") => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const apps = useVisibleApps();
  const drawers = useTilesStore((state) => state.drawers);
  const plan = useMemo(
    () => planCategories(apps, drawers, false),
    [apps, drawers],
  );
  const mine = value === "mine";

  const toggle = (id: DrawerCategory) => {
    haptics.step();
    const next = new Set(mine ? [] : value);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };

  return (
    <View style={styles.list}>
      {CATEGORY_PRESETS.map((preset) => {
        const on = !mine && value.has(preset.id);
        const count = plan.byCategory[preset.id].length;
        const Glyph = DRAWER_ICONS[preset.iconKey];
        return (
          <PressableSurface
            key={preset.id}
            material="inset"
            radius={18}
            style={styles.choice}
            onPress={() => toggle(preset.id)}
          >
            <Glyph size={20} color={on ? colors.accent : colors.textMuted} />
            <View style={styles.choiceText}>
              <Text
                style={[
                  styles.choiceName,
                  { color: colors.text, fontFamily: fonts.semibold },
                ]}
              >
                {preset.name}
              </Text>
              <Text
                style={[
                  styles.choiceSub,
                  { color: colors.textFaint, fontFamily: fonts.regular },
                ]}
              >
                {count === 0
                  ? "No apps yet"
                  : `${count} app${count === 1 ? "" : "s"}`}
              </Text>
            </View>
            <Tick on={on} />
          </PressableSurface>
        );
      })}
      <PressableSurface
        material={mine ? "accent" : "inset"}
        radius={18}
        style={styles.choice}
        onPress={() => {
          haptics.step();
          onChange(mine ? new Set(CATEGORY_PRESETS.map((p) => p.id)) : "mine");
        }}
      >
        <View style={styles.choiceText}>
          <Text
            style={[
              styles.choiceName,
              {
                color: mine ? colors.accentInk : colors.text,
                fontFamily: fonts.semibold,
              },
            ]}
          >
            I’ll make them myself
          </Text>
          <Text
            style={[
              styles.choiceSub,
              {
                color: mine ? colors.accentInk : colors.textFaint,
                fontFamily: fonts.regular,
              },
            ]}
          >
            Start empty - hold the Leaf and pick New drawer
          </Text>
        </View>
        <Tick on={mine} onAccent />
      </PressableSurface>
    </View>
  );
}

function Tick({ on, onAccent }: { on: boolean; onAccent?: boolean }) {
  const colors = useColors();
  const fill = onAccent ? colors.accentInk : colors.accent;
  const ink = onAccent ? colors.accent : colors.accentInk;
  return (
    <View
      style={[
        styles.tick,
        on
          ? { backgroundColor: fill, borderColor: fill }
          : { borderColor: colors.textFaint },
      ]}
    >
      {on ? <Check size={14} color={ink} strokeWidth={3} /> : null}
    </View>
  );
}

function TuckToggle() {
  const on = useUiStore((state) => state.hidePinnedTiles);
  const setOn = useUiStore((state) => state.setHidePinnedTiles);
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <PressableSurface
      material="inset"
      radius={18}
      style={styles.choice}
      onPress={() => {
        haptics.step();
        setOn(!on);
      }}
    >
      <ChevronsUp size={20} color={on ? colors.accent : colors.textMuted} />
      <View style={styles.choiceText}>
        <Text
          style={[
            styles.choiceName,
            { color: colors.text, fontFamily: fonts.semibold },
          ]}
        >
          Tuck pinned apps away
        </Text>
        <Text
          style={[
            styles.choiceSub,
            { color: colors.textFaint, fontFamily: fonts.regular },
          ]}
        >
          Your pinned apps will be displayed below the search bar and can be
          pulled up and down
        </Text>
      </View>
      <Tick on={on} />
    </PressableSurface>
  );
}

/**
 * Leaf Assistant: off unless chosen here. Says plainly what it is - not an AI or an LLM, never goes online by
 * itself, reads only the cards.
 */
function AssistantChoice() {
  const on = useAssistantStore((state) => state.enabled);
  const note = useAssistantNote();
  const colors = useColors();
  const fonts = useFontFamily();
  // The tour below covers what the 1.6 update prompt would tell an existing user: no need to show them that as well.
  useEffect(() => {
    useAssistantStore.getState().setSuperchargeSeen(true);
  }, []);
  const pick = (value: boolean) => {
    haptics.step();
    useAssistantStore.getState().setEnabled(value);
  };
  return (
    <View style={styles.list}>
      <Surface material="inset" radius={18} style={styles.noteBox}>
        <Sparkles size={20} color={colors.accent} />
        <Text style={[styles.choiceSub, styles.noteText, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          {note}
        </Text>
      </Surface>
      <PressableSurface material="inset" radius={18} style={styles.choice} onPress={() => pick(true)}>
        <View style={styles.choiceText}>
          <Text style={[styles.choiceName, { color: colors.text, fontFamily: fonts.semibold }]}>Turn it on</Text>
          <Text style={[styles.choiceSub, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            A sparkle appears in Root’s search bar
          </Text>
        </View>
        <Tick on={on} />
      </PressableSurface>
      <PressableSurface material="inset" radius={18} style={styles.choice} onPress={() => pick(false)}>
        <View style={styles.choiceText}>
          <Text style={[styles.choiceName, { color: colors.text, fontFamily: fonts.semibold }]}>Leave it off</Text>
          <Text style={[styles.choiceSub, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            You can switch it on any time in Settings
          </Text>
        </View>
        <Tick on={!on} />
      </PressableSurface>
      {/* Switched on: a short tour of it, and the way to supercharge it. */}
      {on ? <AssistantTour /> : null}
    </View>
  );
}

/** Usage access, notification access and the home-app switch - each shows ✓ once granted. */
let homeSwitchSeeded = false;

function Permissions() {
  const isHome = useUiStore((state) => state.isHomeApp);
  const [usage, setUsage] = useState(false);
  const [notifications, setNotifications] = useState(false);

  // Not the home app yet: the switch starts on, once (it can be turned off).
  useEffect(() => {
    if (homeSwitchSeeded) return;
    homeSwitchSeeded = true;
    if (!useUiStore.getState().isHomeApp) useUiStore.getState().setHomePromptPending(true);
  }, []);

  const refresh = useCallback(() => {
    hasUsageAccess()
      .then(setUsage)
      .catch(() => {});
    hasNotificationAccess()
      .then(setNotifications)
      .catch(() => {});
    RNLauncherKitHelper.getDefaultLauncherPackageName()
      .then((pkg) =>
        useUiStore.getState().setIsHomeApp(pkg === Application.applicationId),
      )
      .catch(() => {});
  }, []);

  // Granted in Android's settings, then back here: re-check.
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  return (
    <View style={styles.list}>
      <PermissionRow
        Icon={Clock}
        title="Usage access"
        sub="Shows how long you’ve spent in each app and drawer"
        granted={usage}
        onPress={() =>
          void IntentLauncher.startActivityAsync(
            IntentLauncher.ActivityAction.USAGE_ACCESS_SETTINGS,
          )
        }
      />
      <PermissionRow
        Icon={Bell}
        title="Notification access"
        sub="Notification dots, live updates and the media player"
        granted={notifications}
        onPress={() =>
          void IntentLauncher.startActivityAsync(
            IntentLauncher.ActivityAction.NOTIFICATION_LISTENER_SETTINGS,
          )
        }
      />
      {isHome ? (
        <PermissionRow
          Icon={Home}
          title={`${APP_NAME} is your home screen`}
          sub="So the home button brings you here"
          granted
          onPress={() => {}}
        />
      ) : (
        <HomeAppToggle />
      )}
    </View>
  );
}

/**
 * "Set Leaf as your home app" as a switch. It doesn't open Android's picker
 * here - that waits until setup is done and home is on screen (HomeAppPrompt).
 */
function HomeAppToggle() {
  const on = useUiStore((state) => state.homePromptPending);
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <PressableSurface
      material="inset"
      radius={18}
      style={styles.choice}
      onPress={() => {
        haptics.step();
        useUiStore.getState().setHomePromptPending(!on);
      }}
    >
      <Home size={20} color={on ? colors.accent : colors.textMuted} />
      <View style={styles.choiceText}>
        <Text style={[styles.choiceName, { color: colors.text, fontFamily: fonts.semibold }]}>
          Set {APP_NAME} as your home app
        </Text>
        <Text style={[styles.choiceSub, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          {on ? "Android's picker opens once we’re home" : 'So the home button brings you here'}
        </Text>
      </View>
      <Switch
        value={on}
        onValueChange={(next) => {
          haptics.step();
          useUiStore.getState().setHomePromptPending(next);
        }}
        trackColor={{ true: colors.accent }}
      />
    </PressableSurface>
  );
}

function PermissionRow({
  Icon,
  title,
  sub,
  granted,
  onPress,
  highlight,
}: {
  Icon: typeof Clock;
  title: string;
  sub: string;
  granted: boolean;
  onPress: () => void;
  highlight?: boolean;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const accent = highlight && !granted;
  return (
    <PressableSurface
      material={accent ? "accent" : "inset"}
      radius={18}
      style={styles.choice}
      disabled={granted}
      onPress={() => {
        haptics.step();
        onPress();
      }}
    >
      <Icon
        size={20}
        color={
          accent ? colors.accentInk : granted ? colors.accent : colors.textMuted
        }
      />
      <View style={styles.choiceText}>
        <Text
          style={[
            styles.choiceName,
            {
              color: accent ? colors.accentInk : colors.text,
              fontFamily: fonts.semibold,
            },
          ]}
        >
          {title}
        </Text>
        <Text
          style={[
            styles.choiceSub,
            {
              color: accent ? colors.accentInk : colors.textFaint,
              fontFamily: fonts.regular,
            },
          ]}
        >
          {granted ? "All set" : sub}
        </Text>
      </View>
      {granted ? (
        <View
          style={[
            styles.tick,
            { backgroundColor: colors.accent, borderColor: colors.accent },
          ]}
        >
          <Check size={14} color={colors.accentInk} strokeWidth={3} />
        </View>
      ) : null}
    </PressableSurface>
  );
}

function Thanks() {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.hero}>
      <Surface material="accent" radius={40} style={styles.leaf}>
        <Check size={36} color={colors.accentInk} strokeWidth={3} />
      </Surface>
      <Text
        style={[
          styles.heroTitle,
          { color: colors.text, fontFamily: fonts.heavy },
        ]}
      >
        Thank you.
      </Text>
      <Text
        style={[
          styles.heroSub,
          { color: colors.textMuted, fontFamily: fonts.regular },
        ]}
      >
        That’s everything. Now we’re home - swipe left for your widgets, right
        for every app, and hold the Leaf for more.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  skip: { position: "absolute", right: 20, top: 12 },
  skipLabel: { fontSize: 15 },
  progressWrap: { alignItems: "center" },
  phase: { fontSize: 12, marginTop: -6, paddingBottom: 6 },
  progress: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    paddingTop: 12,
    paddingBottom: 8,
  },
  dash: {
    height: 6,
    borderRadius: 3,
  },
  page: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  step: {
    gap: 8,
  },
  title: {
    fontSize: 34,
    letterSpacing: -0.5,
  },
  sub: {
    fontSize: 15,
    lineHeight: 21,
  },
  stepBody: {
    marginTop: 18,
    gap: 14,
  },
  bleed: {
    marginHorizontal: -20,
  },
  hero: {
    flex: 1,
    justifyContent: "center",
    gap: 14,
    paddingBottom: 40,
  },
  leaf: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  heroTitle: {
    fontSize: 56,
    letterSpacing: -1,
  },
  heroSub: {
    fontSize: 17,
    lineHeight: 24,
  },
  restore: {
    alignSelf: "flex-start",
    paddingVertical: 6,
  },
  restoreLabel: {
    fontSize: 15,
  },
  list: {
    gap: 8,
  },
  fontRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    height: 60,
    paddingHorizontal: 18,
  },
  fontSample: {
    fontSize: 26,
    width: 44,
  },
  fontName: {
    flex: 1,
    fontSize: 17,
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  choiceText: {
    flex: 1,
    gap: 2,
  },
  choiceName: {
    fontSize: 16,
  },
  choiceSub: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  noteBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 14,
    padding: 16,
  },
  noteText: {
    flex: 1,
  },
  tick: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  backLabel: {
    fontSize: 15,
  },
  next: {
    height: 52,
    minWidth: 132,
    paddingHorizontal: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  nextLabel: {
    fontSize: 16,
  },
});
