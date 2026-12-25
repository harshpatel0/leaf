import { Image } from 'expo-image';
import * as IntentLauncher from 'expo-intent-launcher';
import { router, useIsFocused } from 'expo-router';
import { Accessibility, Plus, Timer, X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { WellbeingAppPickerSheet } from '@/components/settings/WellbeingAppPickerSheet';
import { WellbeingLimitSheet } from '@/components/settings/WellbeingLimitSheet';
import { BOTTOM_BAR_SPACE } from '@/consts/layout';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useAllUsageMinutes, useAppUsageMinutes, useUsageShare } from '@/data/usageStore';
import { useWellbeingStore, type AppLimit } from '@/data/wellbeingStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { isWellbeingAccessEnabled, openAccessibilitySettings } from '@/native/apps';
import { hasUsageAccess } from '@/native/usageStats';
import { DemoStage } from '@/showcase/DemoStage';
import { ProgressFill } from '@/ui/ProgressFill';
import { Row } from '@/ui/Row';
import { PressableSurface, Surface } from '@/ui/Surface';

function minutesText(minutes: number): string {
  const whole = Math.round(minutes);
  if (whole < 60) return `${whole} min`;
  return whole % 60 === 0 ? `${whole / 60} h` : `${Math.floor(whole / 60)} h ${whole % 60} min`;
}

/** Digital Wellbeing: set a usage limit on an app (gentle or strict). The block itself is the Blocked screen. */
export default function WellbeingScreen() {
  const colors = useColors();
  const fonts = useFontFamily();
  const enabled = useWellbeingStore((state) => state.enabled);
  const limits = useWellbeingStore((state) => state.limits);
  const packages = Object.keys(limits);
  const focused = useIsFocused();
  const [usageAccess, setUsageAccess] = useState(false);
  const [limiterAccess, setLimiterAccess] = useState(false);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  const check = useCallback(() => {
    void hasUsageAccess().then(setUsageAccess).catch(() => {});
    setLimiterAccess(isWellbeingAccessEnabled());
  }, []);
  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => sub.remove();
  }, [check]);

  const ready = usageAccess && limiterAccess;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.backgroundSolid }]} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Text style={[styles.title, { fontFamily: fonts.heavy, color: colors.text }]}>Digital Wellbeing</Text>
        <PressableSurface material="inset" radius={18} onPress={() => router.back()} hitSlop={12} style={styles.close}>
          <X size={18} color={colors.text} />
        </PressableSurface>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: BOTTOM_BAR_SPACE }}>
        {packages.length === 0 ? <DemoStage demo="pause" height={280} playing={focused && !picking && editing === null} /> : null}
        <Row
          variant="toggle"
          icon={<Timer size={18} color={colors.textMuted} />}
          label="App limits"
          description="Gentle has you pause before an app opens. Strict stops it at your daily limit, then allows a few minutes every half hour"
          value={enabled}
          onValueChange={(on) => useWellbeingStore.getState().setEnabled(on)}
        />

        <Row variant="header" label="Access" />
        <Row
          variant="nav"
          icon={<Timer size={18} color={usageAccess ? colors.accent : colors.textMuted} />}
          label="Usage access"
          description="Lets Leaf count how long each app has been open"
          value={usageAccess ? 'Granted' : 'Grant'}
          onPress={() => void IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.USAGE_ACCESS_SETTINGS)}
        />
        <Row
          variant="nav"
          icon={<Accessibility size={18} color={limiterAccess ? colors.accent : colors.textMuted} />}
          label="Limiter access"
          description="Under Accessibility. It only sees which app just opened, never what’s on screen"
          value={limiterAccess ? 'On' : 'Turn on'}
          onPress={openAccessibilitySettings}
        />

        <Row variant="header" label="Limited apps" />
        <TodayTotal />
        {packages.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            No limits yet.{ready ? '' : ' Turn on both accesses above first, or the limits can’t hold.'}
          </Text>
        ) : (
          <View style={styles.list}>
            {packages.map((pkg) => (
              <LimitedApp key={pkg} packageName={pkg} limit={limits[pkg]} onPress={() => setEditing(pkg)} />
            ))}
          </View>
        )}

        <PressableSurface material="accent" radius={26} onPress={() => setPicking(true)} style={styles.add}>
          <Plus size={18} color={colors.accentInk} />
          <Text style={[styles.addText, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Limit an app</Text>
        </PressableSurface>
      </ScrollView>

      <WellbeingAppPickerSheet
        visible={picking}
        onClose={() => setPicking(false)}
        onPick={(pkg) => {
          setPicking(false);
          setEditing(pkg);
        }}
      />
      <WellbeingLimitSheet packageName={editing} onClose={() => setEditing(null)} />
    </SafeAreaView>
  );
}

function TodayTotal() {
  const colors = useColors();
  const fonts = useFontFamily();
  const total = useAllUsageMinutes();
  return (
    <Text style={[styles.empty, { color: colors.textMuted, fontFamily: fonts.regular }]}>
      {total > 0 ? `Your phone today: ${minutesText(total)} across all apps.` : 'Today’s phone use shows once Usage access is on.'}
    </Text>
  );
}

function LimitedApp({ packageName, limit, onPress }: { packageName: string; limit: AppLimit; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const app = useInstalledAppsStore((state) => state.apps.find((a) => a.packageName === packageName));
  const icon = useResolvedAppIcon(packageName, app?.iconUri ?? null);
  const used = useAppUsageMinutes(packageName);
  const strict = limit.mode === 'strict';
  const share = useUsageShare(packageName);
  const fraction = limit.minutes === 0 ? 1 : Math.min(1, used / limit.minutes);
  return (
    <Pressable onPress={onPress}>
      <Surface material="card" radius={20} style={styles.card}>
        {icon ? (
          <Image source={{ uri: icon }} style={styles.icon} contentFit="contain" transition={0} />
        ) : (
          <View style={styles.icon} />
        )}
        <View style={styles.cardText}>
          <View style={styles.cardTop}>
            <Text style={[styles.cardName, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
              {app?.label ?? packageName}
            </Text>
            <Text style={[styles.cardMode, { color: colors.accentText, fontFamily: fonts.medium }]}>
              {limit.mode === 'strict' ? 'Strict' : 'Gentle'}
            </Text>
          </View>
          <Text style={[styles.cardUse, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            {`${minutesText(used)} today, ${share}% of your phone time`}
          </Text>
          <Text style={[styles.cardUse, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            {strict
              ? `${limit.minutes === 0 ? 'Always limited' : `Free for ${minutesText(limit.minutes)}`}, then ${limit.windowMinutes ?? 2} min at a time`
              : `${limit.minutes === 0 ? 'Pauses' : `Free for ${minutesText(limit.minutes)}, then pauses`} ${limit.waitSeconds} sec before it opens`}
          </Text>
          <View style={[styles.track, { backgroundColor: colors.borderStrong }]}>
            <ProgressFill fraction={fraction} color={colors.accent} style={styles.fill} />
          </View>
        </View>
      </Surface>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  title: { fontSize: 28 },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  empty: { fontSize: 13, paddingHorizontal: 20, paddingBottom: 8 },
  list: { paddingHorizontal: 16, gap: 10 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  icon: { width: 40, height: 40 },
  cardText: { flex: 1, gap: 4 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  cardName: { flex: 1, fontSize: 15 },
  cardMode: { fontSize: 12 },
  cardUse: { fontSize: 12 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 2 },
  fill: { height: 6, borderRadius: 3 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    marginHorizontal: 16,
    marginTop: 18,
  },
  addText: { fontSize: 16 },
});
