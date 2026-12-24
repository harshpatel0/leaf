import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageId } from '@/consts/pages';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useUiStore } from '@/data/uiStore';
import { blockedScreens, useWellbeingStore } from '@/data/wellbeingStore';
import { useAppUsageMinutes } from '@/data/usageStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNowSeconds } from '@/hooks/useNow';
import { launchApp, wellbeingGrant, wellbeingState } from '@/native/apps';
import { ProgressFill } from '@/ui/ProgressFill';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

function minutesLabel(minutes: number): string {
  const whole = Math.round(minutes);
  if (whole < 60) return `${whole} min`;
  const hours = Math.floor(whole / 60);
  return whole % 60 === 0 ? `${hours} h` : `${hours} h ${whole % 60} min`;
}

function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function goHome() {
  useUiStore.getState().setCurrentPage(PageId.Tiles);
  // Back to the home already under this screen: `replace` would mount a second copy of every page on top of it.
  router.dismissTo('/');
}

/**
 * Shown over an app that's past its limit (Settings → Digital Wellbeing). The App Limiter service
 * brings it up the moment the app opens. Gentle waits out a countdown; strict opens for two minutes
 * at a time.
 */
export default function BlockedScreen() {
  const { pkg } = useLocalSearchParams<{ pkg?: string }>();
  const packageName = pkg ?? '';
  const colors = useColors();
  const fonts = useFontFamily();
  const app = useInstalledAppsStore((state) => state.apps.find((a) => a.packageName === packageName));
  const limit = useWellbeingStore((state) => state.limits[packageName]);
  const used = useAppUsageMinutes(packageName);
  const [shownAt] = useState(() => Date.now());
  const [state] = useState(() => wellbeingState(packageName));
  const now = useNowSeconds(true) || shownAt;

  useEffect(() => {
    blockedScreens.up += 1;
    return () => {
      blockedScreens.up -= 1;
    };
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      goHome();
      return true;
    });
    return () => sub.remove();
  }, []);

  const name = app?.label ?? 'This app';
  const strict = limit ? limit.mode === 'strict' : (state?.strict ?? false);
  const allowance = limit?.minutes ?? 0;
  const windowMinutes = state?.windowMinutes ?? limit?.windowMinutes ?? 2;

  const waitLeft = strict ? 0 : Math.max(0, (state?.waitSeconds ?? limit?.waitSeconds ?? 15) - (now - shownAt) / 1000);
  const strictLeft = strict ? Math.max(0, ((state?.nextGrantAt ?? 0) - now) / 1000) : 0;
  const ready = strict ? strictLeft <= 0 : waitLeft <= 0;

  const open = () => {
    if (!wellbeingGrant(packageName)) return;
    haptics.success();
    // Leave this screen too, or coming home later lands on it (with the wait already over for the next block).
    if (launchApp(packageName, app?.activityName ?? null)) goHome();
  };

  let buttonLabel: string;
  if (strict) buttonLabel = ready ? `Open for ${windowMinutes} minutes` : `Opens again in ${clock(strictLeft)}`;
  else buttonLabel = ready ? 'Continue' : `Continue in ${Math.ceil(waitLeft)}s`;

  const title = strict ? `${name} is resting` : 'Take a breath';
  const body = strict
    ? `You've used up today's ${allowance === 0 ? 'time' : minutesLabel(allowance)}. It opens for ${windowMinutes} minutes at a time, once every 30 minutes.`
    : `You've had ${minutesLabel(used)} of ${name} today${allowance > 0 ? `, past your ${minutesLabel(allowance)} free` : ''}. Still want in?`;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.backgroundSolid }]} edges={['top', 'bottom']}>
      <View style={styles.center}>
        {app?.iconUri ? (
          <Image source={{ uri: app.iconUri }} style={styles.icon} contentFit="contain" transition={0} />
        ) : (
          <View style={styles.icon} />
        )}
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }]}>{title}</Text>
        <Text style={[styles.body, { color: colors.textMuted, fontFamily: fonts.regular }]}>{body}</Text>

        {allowance > 0 ? (
          <Surface material="card" radius={20} style={styles.meter}>
            <View style={styles.meterRow}>
              <Text style={[styles.meterText, { color: colors.text, fontFamily: fonts.medium }]}>Today</Text>
              <Text style={[styles.meterText, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                {minutesLabel(used)} of {minutesLabel(allowance)}
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: colors.borderStrong }]}>
              <ProgressFill fraction={Math.min(1, used / allowance)} color={colors.accent} style={styles.fill} />
            </View>
          </Surface>
        ) : null}
      </View>

      <View style={styles.actions}>
        <PressableSurface
          material={ready ? 'accent' : 'inset'}
          radius={26}
          onPress={ready ? open : undefined}
          style={styles.button}
        >
          <Text style={[styles.buttonText, { color: ready ? colors.accentInk : colors.textFaint, fontFamily: fonts.semibold }]}>
            {buttonLabel}
          </Text>
        </PressableSurface>
        <PressableSurface material="inset" radius={26} onPress={goHome} style={styles.button}>
          <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.semibold }]}>Go home</Text>
        </PressableSurface>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 24,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  icon: {
    width: 84,
    height: 84,
    marginBottom: 6,
  },
  title: {
    fontSize: 28,
    textAlign: 'center',
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    maxWidth: 320,
  },
  meter: {
    alignSelf: 'stretch',
    marginTop: 14,
    padding: 16,
    gap: 10,
  },
  meterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  meterText: {
    fontSize: 13,
  },
  track: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: 4,
  },
  actions: {
    gap: 10,
    paddingBottom: 16,
  },
  button: {
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 16,
  },
});
