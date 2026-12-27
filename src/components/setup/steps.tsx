import * as Application from 'expo-application';
import { Image } from 'expo-image';
import * as IntentLauncher from 'expo-intent-launcher';
import { Bell, Check, ChevronsUp, Clock, Home, Ellipsis, ImagePlus, Pipette, Smartphone, Sparkles, type LucideIcon } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { RNLauncherKitHelper } from 'react-native-launcher-kit';

import { useAssistantStore } from '@/assistant/store';
import { AccentSheet } from '@/components/settings/AccentSheet';
import { BackgroundSheet } from '@/components/settings/BackgroundSheet';
import { DRAWER_POSITION_LABEL } from '@/components/settings/DrawerPositionSheet';
import { IconPackSheet } from '@/components/settings/IconPackSheet';
import { Offer, Pill, SIDE, Strip, Tick } from '@/components/setup/parts';
import { CATEGORY_PRESETS, type DrawerCategory } from '@/consts/appCategories';
import { PRESET_BACKGROUNDS, presetPreview } from '@/consts/backgrounds';
import { ACCENT_PRESETS, inkFor, SURFACE_STYLE_LABEL, THEME_LABEL, THEME_ORDER, type SurfaceStyle } from '@/consts/colors';
import { DRAWER_ICONS } from '@/consts/drawerIcons';
import { FONT_FAMILY_LABEL, FONT_FAMILY_ORDER, FONT_WEIGHTS } from '@/consts/fonts';
import { THEME_ICON } from '@/consts/themeIcons';
import { useBackgroundStore } from '@/data/backgroundStore';
import { useIconPackStore } from '@/data/iconPackStore';
import { useTilesStore } from '@/data/tilesStore';
import { useUiStore, type DrawerHorizontal, type DrawerVertical, type IconSource } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useVisibleApps } from '@/hooks/useVisibleApps';
import { hasNotificationAccess } from '@/native/notifications';
import { hasUsageAccess } from '@/native/usageStats';
import { WIDGETS } from '@/root/registry';
import { ADDABLE, type AddableCard } from '@/showcase/AddCards';
import type { DemoId } from '@/showcase/demos';
import { PressableSurface } from '@/ui/Surface';
import { planCategories } from '@/utils/categorize';
import { haptics } from '@/utils/haptics';

/** Every choice applies as it's made: the small phone above, and Leaf behind it, change with it. */

/** The themes without a picture (Focus, Sun, …) would hide the one just picked, so it brings back one that shows it. */
function showPicture() {
  const { theme, setTheme } = useUiStore.getState();
  if (theme !== 'light' && theme !== 'dark') setTheme(theme === 'sun' ? 'light' : 'dark');
}

export function BackgroundStep() {
  const colors = useColors();
  const source = useBackgroundStore((state) => state.source);
  const presetId = useBackgroundStore((state) => state.presetId);
  const loading = useBackgroundStore((state) => state.downloadingId);
  const [more, setMore] = useState(false);
  return (
    <>
      <Strip>
        {PRESET_BACKGROUNDS.map((preset) => {
          const selected = source === 'photo' && presetId === preset.id;
          return (
            <Pressable
              key={preset.id}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${preset.title}, by ${preset.photographer}`}
              onPress={() => {
                haptics.step();
                showPicture();
                void useBackgroundStore.getState().choosePreset(preset);
              }}
              style={[styles.picture, { borderColor: selected ? colors.accent : 'transparent', backgroundColor: colors.tile }]}
            >
              <Image source={presetPreview(preset)} style={styles.pictureFill} contentFit="cover" cachePolicy="memory-disk" transition={150} />
              {loading === preset.id ? <ActivityIndicator color="#FFFFFF" style={StyleSheet.absoluteFill} /> : null}
              {selected ? (
                <View style={[styles.pictureTick, { backgroundColor: colors.accent }]}>
                  <Check size={13} color={colors.accentInk} strokeWidth={3} />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </Strip>
      <Strip>
        <Pill label="Your wallpaper" Icon={Smartphone} selected={source === 'system'} onPress={() => {
            showPicture();
            void useBackgroundStore.getState().switchToSystemWallpaper();
          }} />
        <Pill label="A photo" Icon={ImagePlus} selected={false} onPress={() => {
            showPicture();
            void useBackgroundStore.getState().pickPhoto();
          }} />
        <Pill label="More" Icon={Ellipsis} selected={false} onPress={() => setMore(true)} />
      </Strip>
      <BackgroundSheet visible={more} onClose={() => setMore(false)} />
    </>
  );
}

const SURFACES: SurfaceStyle[] = ['glass', 'classic', 'aurora', 'pastel'];

export function ColourStep() {
  const colors = useColors();
  const theme = useUiStore((state) => state.theme);
  const surface = useUiStore((state) => state.surfaceStyle);
  const accent = useUiStore((state) => state.accent);
  const { setTheme, setSurfaceStyle, setAccent } = useUiStore.getState();
  const [custom, setCustom] = useState(false);
  const preset = ACCENT_PRESETS.some((option) => option.value.toLowerCase() === accent.toLowerCase());
  return (
    <>
      <Strip title="Theme">
        {THEME_ORDER.map((id) => (
          <Pill key={id} label={THEME_LABEL[id]} Icon={THEME_ICON[id]} selected={id === theme} onPress={() => setTheme(id)} />
        ))}
      </Strip>
      <Strip title="Accent">
        {ACCENT_PRESETS.map((option) => {
          const selected = option.value.toLowerCase() === accent.toLowerCase();
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={option.name}
              onPress={() => {
                haptics.step();
                setAccent(option.value);
              }}
              style={[styles.swatch, { borderColor: selected ? colors.text : 'transparent' }]}
            >
              <View style={[styles.swatchFill, { backgroundColor: option.value }]}>{selected ? <Check size={17} color={inkFor(option.value)} strokeWidth={3} /> : null}</View>
            </Pressable>
          );
        })}
        <Pressable accessibilityRole="button" accessibilityLabel="Another colour" onPress={() => setCustom(true)} style={[styles.swatch, { borderColor: preset ? 'transparent' : colors.text }]}>
          <View style={[styles.swatchFill, { backgroundColor: preset ? colors.tile : accent }]}>
            <Pipette size={17} color={preset ? colors.text : inkFor(accent)} />
          </View>
        </Pressable>
      </Strip>
      <Strip title="Surface">
        {SURFACES.map((id) => (
          <Pill key={id} label={SURFACE_STYLE_LABEL[id]} selected={id === surface} onPress={() => setSurfaceStyle(id)} />
        ))}
      </Strip>
      <AccentSheet visible={custom} onClose={() => setCustom(false)} />
    </>
  );
}

const ICONS: { id: IconSource; label: string }[] = [
  { id: 'system', label: 'As they are' },
  { id: 'lineart', label: 'Line art' },
  { id: 'iconpack', label: 'Icon pack' },
];

export function TypeStep() {
  const colors = useColors();
  const font = useUiStore((state) => state.fontFamily);
  const icons = useUiStore((state) => state.iconSource);
  const [packs, setPacks] = useState(false);
  return (
    <>
      <Strip title="Font">
        {FONT_FAMILY_ORDER.map((id) => {
          const selected = id === font;
          const ink = selected ? colors.accentInk : colors.text;
          return (
            <PressableSurface
              key={id}
              material={selected ? 'accent' : 'inset'}
              radius={20}
              style={styles.font}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => {
                haptics.step();
                useUiStore.getState().setFontFamily(id);
              }}
            >
              <Text style={{ fontSize: 32, color: ink, fontFamily: FONT_WEIGHTS[id].heavy }}>Aa</Text>
              <Text numberOfLines={1} style={{ fontSize: 12.5, color: ink, fontFamily: FONT_WEIGHTS[id].medium }}>
                {FONT_FAMILY_LABEL[id]}
              </Text>
            </PressableSurface>
          );
        })}
      </Strip>
      <Strip title="Icons">
        {ICONS.map(({ id, label }) => (
          <Pill
            key={id}
            label={label}
            selected={id === icons}
            onPress={() => {
              useUiStore.getState().setIconSource(id);
              if (id === 'iconpack') setPacks(true);
            }}
          />
        ))}
      </Strip>
      <IconPackSheet
        visible={packs}
        onClose={() => {
          setPacks(false);
          // None picked: nothing would have changed, so don't say it did.
          if (useIconPackStore.getState().selectedPacks.length === 0) useUiStore.getState().setIconSource('system');
        }}
      />
    </>
  );
}

export function DrawersStep({ value, onChange }: { value: Set<DrawerCategory>; onChange: (value: Set<DrawerCategory>) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const apps = useVisibleApps();
  const drawers = useTilesStore((state) => state.drawers);
  const plan = useMemo(() => planCategories(apps, drawers, false), [apps, drawers]);
  return (
    <View style={styles.grid}>
      {CATEGORY_PRESETS.map((preset) => {
        const on = value.has(preset.id);
        const count = plan.byCategory[preset.id].length;
        const Glyph = DRAWER_ICONS[preset.iconKey];
        return (
          <PressableSurface
            key={preset.id}
            material="inset"
            radius={20}
            style={styles.drawer}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            onPress={() => {
              haptics.step();
              const next = new Set(value);
              if (!next.delete(preset.id)) next.add(preset.id);
              onChange(next);
            }}
          >
            <Glyph size={18} color={on ? colors.accentText : colors.textMuted} />
            <View style={styles.fill}>
              <Text numberOfLines={1} style={[styles.drawerName, { color: colors.text, fontFamily: fonts.semibold }]}>
                {preset.name}
              </Text>
              <Text style={[styles.drawerCount, { color: colors.textMuted, fontFamily: fonts.regular }]}>{count === 0 ? 'Nothing to add' : `${count} app${count === 1 ? '' : 's'}`}</Text>
            </View>
            <Tick on={on} />
          </PressableSurface>
        );
      })}
    </View>
  );
}

export function CardsStep({ already, value, onChange }: { already: AddableCard[]; value: AddableCard[]; onChange: (value: AddableCard[]) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <>
      <View style={styles.grid}>
        {ADDABLE.map((type) => {
          const { name, Icon } = WIDGETS[type];
          const there = already.includes(type);
          const on = there || value.includes(type);
          return (
            <PressableSurface
              key={type}
              material="inset"
              radius={20}
              style={styles.drawer}
              disabled={there}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: there }}
              onPress={() => {
                haptics.step();
                onChange(on ? value.filter((other) => other !== type) : [...value, type]);
              }}
            >
              <Icon size={18} color={on ? colors.accentText : colors.textMuted} />
              <View style={styles.fill}>
                <Text numberOfLines={1} style={[styles.drawerName, { color: colors.text, fontFamily: fonts.semibold }]}>
                  {name}
                </Text>
                {there ? <Text style={[styles.drawerCount, { color: colors.textMuted, fontFamily: fonts.regular }]}>On Root</Text> : null}
              </View>
              <Tick on={on} />
            </PressableSurface>
          );
        })}
      </View>
      <Text style={[styles.more, { color: colors.textMuted, fontFamily: fonts.regular }]}>There are plenty more on Root, one swipe from home.</Text>
    </>
  );
}

const DOWN: DrawerVertical[] = ['top', 'middle', 'bottom'];
const ACROSS: DrawerHorizontal[] = ['left', 'center', 'right'];

export function LayoutStep({ show }: { show: (demo: DemoId) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const vertical = useUiStore((state) => state.drawerVertical);
  const horizontal = useUiStore((state) => state.drawerHorizontal);
  const always = useUiStore((state) => !state.hidePinnedTiles);
  return (
    <>
      <View style={styles.place}>
        <View style={[styles.pad, { borderColor: colors.borderStrong }]}>
          {DOWN.map((v) => (
            <View key={v} style={styles.padRow}>
              {ACROSS.map((h) => {
                const selected = v === vertical && h === horizontal;
                return (
                  <Pressable
                    key={h}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={DRAWER_POSITION_LABEL(v, h)}
                    onPress={() => {
                      haptics.step();
                      useUiStore.getState().setDrawerPosition(v, h);
                      show('home');
                    }}
                    style={styles.spot}
                  >
                    <View style={selected ? [styles.spotOn, { backgroundColor: colors.accent }] : [styles.spotOff, { backgroundColor: colors.textFaint }]} />
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        <Text style={[styles.placeLabel, { color: colors.text, fontFamily: fonts.bold }]}>{DRAWER_POSITION_LABEL(vertical, horizontal)}</Text>
      </View>
      <Offer
        Icon={ChevronsUp}
        title="Always show pinned tiles"
        sub="Off, you swipe up for them"
        on={always}
        onPress={() => {
          useUiStore.getState().setHidePinnedTiles(always);
          show('tuck');
        }}
      />
    </>
  );
}

let homeSwitchSeeded = false;

interface Access {
  Icon: LucideIcon;
  title: string;
  sub: string;
  granted: boolean;
  demo: DemoId;
  action: IntentLauncher.ActivityAction;
}

export function SwitchesStep({ show }: { show: (demo: DemoId) => void }) {
  const assistant = useAssistantStore((state) => state.enabled);
  const isHome = useUiStore((state) => state.isHomeApp);
  const homeNext = useUiStore((state) => state.homePromptPending);
  const [usage, setUsage] = useState(false);
  const [notifications, setNotifications] = useState(false);

  useEffect(() => {
    // This covers what the 1.6 prompt would tell someone updating: no need to show them that as well.
    useAssistantStore.getState().setSuperchargeSeen(true);
    // Not the home app yet: the switch starts on, once (it can be turned off).
    if (homeSwitchSeeded) return;
    homeSwitchSeeded = true;
    if (!useUiStore.getState().isHomeApp) useUiStore.getState().setHomePromptPending(true);
  }, []);

  const refresh = useCallback(() => {
    hasUsageAccess().then(setUsage).catch(() => {});
    hasNotificationAccess().then(setNotifications).catch(() => {});
    RNLauncherKitHelper.getDefaultLauncherPackageName()
      .then((name) => useUiStore.getState().setIsHomeApp(name === Application.applicationId))
      .catch(() => {});
  }, []);
  // Granted in Android's settings, then back here: look again.
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  const access: Access[] = [
    { Icon: Bell, title: 'Notifications', sub: 'For At a Glance, replies and music', granted: notifications, demo: 'glance', action: IntentLauncher.ActivityAction.NOTIFICATION_LISTENER_SETTINGS },
    { Icon: Clock, title: 'Screen time', sub: 'For Digital Wellbeing, and time under each app', granted: usage, demo: 'pause', action: IntentLauncher.ActivityAction.USAGE_ACCESS_SETTINGS },
  ];
  return (
    <>
      <Offer
        Icon={Sparkles}
        title="Leaf Assistant"
        sub="Answers from your cards, on this phone"
        on={assistant}
        onPress={() => {
          useAssistantStore.getState().setEnabled(!assistant);
          show('assistant');
        }}
      />
      {access.map(({ Icon, title, sub, granted, demo, action }) => (
        <Offer
          key={title}
          Icon={Icon}
          title={title}
          sub={granted ? undefined : sub}
          on={granted}
          done={granted}
          onPress={() => {
            show(demo);
            void IntentLauncher.startActivityAsync(action).catch(() => {});
          }}
        />
      ))}
      <Offer
        Icon={Home}
        title={isHome ? 'Leaf is your home app' : 'Use Leaf as your home app'}
        sub={isHome ? undefined : homeNext ? 'Android asks when you’re done here' : 'The home button then brings you to Leaf'}
        on={isHome || homeNext}
        done={isHome}
        onPress={() => {
          useUiStore.getState().setHomePromptPending(!homeNext);
          show('home');
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  picture: { width: 84, height: 150, borderRadius: 22, borderWidth: 2.5, padding: 3 },
  pictureFill: { flex: 1, borderRadius: 16 },
  pictureTick: { position: 'absolute', right: 9, bottom: 9, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 50, height: 50, borderRadius: 25, borderWidth: 2, padding: 3 },
  swatchFill: { flex: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  font: { width: 104, height: 92, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  drawer: { flexBasis: '46%', flexGrow: 1, height: 64, flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: 14, paddingRight: 11 },
  drawerName: { fontSize: 14.5 },
  drawerCount: { fontSize: 12 },
  more: { fontSize: 13.5 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 20, paddingHorizontal: SIDE - 14 },
  pad: { borderWidth: 1.5, borderRadius: 20, padding: 4 },
  padRow: { flexDirection: 'row' },
  spot: { width: 48, height: 44, alignItems: 'center', justifyContent: 'center' },
  spotOn: { width: 34, height: 26, borderRadius: 9 },
  spotOff: { width: 9, height: 9, borderRadius: 5 },
  placeLabel: { flex: 1, fontSize: 20 },
});
