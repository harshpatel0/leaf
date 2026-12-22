import { Image } from 'expo-image';
import * as IntentLauncher from 'expo-intent-launcher';
import { Hourglass } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';
import { PageId } from '@/consts/pages';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useUsageStore } from '@/data/usageStore';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { hasUsageAccess } from '@/native/usageStats';
import { PinnedLine } from '@/root/PinnedLine';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { PressableSurface } from '@/ui/Surface';
import { createStyles } from '@/ui/styles';

interface ScreenTimeData {
  /** How many apps the expanded card lists. */
  count?: number;
}

const COUNTS = [3, 5, 8] as const;
const DEFAULT_COUNT = 5;

/** "2h 14m", "45m", "<1m". */
export function formatMinutes(minutes: number): string {
  const total = Math.round(minutes);
  if (minutes > 0 && total === 0) return '<1m';
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

interface Usage {
  total: number;
  top: { app: InstalledApp; minutes: number }[];
}

/** Today's total across every app, and the apps used most - from the shared usage numbers. */
function useScreenTime(count: number): Usage {
  const minutesByPackage = useUsageStore((state) => state.minutesByPackage);
  const apps = useInstalledAppsStore((state) => state.apps);
  return useMemo(() => {
    const byPackage = new Map(apps.map((app) => [app.packageName, app]));
    const used = Object.entries(minutesByPackage)
      .filter(([pkg, minutes]) => minutes > 0 && byPackage.has(pkg))
      .map(([pkg, minutes]) => ({ app: byPackage.get(pkg) as InstalledApp, minutes }))
      .sort((a, b) => b.minutes - a.minutes);
    return { total: used.reduce((sum, item) => sum + item.minutes, 0), top: used.slice(0, count) };
  }, [minutesByPackage, apps, count]);
}

/** Whether usage access is on - checked again on every return from Android's settings. */
function useUsageAccess(): boolean | null {
  const active = useAppActive();
  const [granted, setGranted] = useState<boolean | null>(null);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    hasUsageAccess()
      .then((ok) => !cancelled && setGranted(ok))
      .catch(() => !cancelled && setGranted(false));
    return () => {
      cancelled = true;
    };
  }, [active]);
  return granted;
}

function ScreenTimeBody({ card, expanded, fullscreen, narrow, header }: WidgetBodyProps) {
  const data = card.data as ScreenTimeData;
  const colors = useColors();
  const fonts = useFontFamily();
  const access = useUsageAccess();
  const { total, top } = useScreenTime(fullscreen ? 20 : narrow ? Math.min(4, data.count ?? DEFAULT_COUNT) : (data.count ?? DEFAULT_COUNT));
  const most = top[0]?.minutes ?? 1;

  return (
    <View style={styles.gap}>
      <View style={narrow ? styles.topNarrow : styles.top}>
        <View style={narrow ? undefined : styles.headerCol}>{header}</View>
        {access ? (
          <Text style={[styles.total, narrow && styles.totalNarrow, { color: colors.accentText, fontFamily: fonts.bold }]}>{formatMinutes(total)}</Text>
        ) : null}
      </View>

      {access === false ? (
        <View style={styles.gap}>
          <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            Turn on usage access for Leaf to see how long you’ve spent in each app today.
          </Text>
          <PressableSurface
            material="accent"
            radius={20}
            style={styles.access}
            onPress={() => void IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.USAGE_ACCESS_SETTINGS)}
          >
            <Text style={[styles.accessLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>Open usage access</Text>
          </PressableSurface>
        </View>
      ) : null}

      {access && (expanded || fullscreen) ? (
        top.length === 0 ? (
          <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>Nothing used yet today.</Text>
        ) : (
          <View style={styles.list}>
            <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]}>MOST USED TODAY</Text>
            {top.map(({ app, minutes }) => (
              <UsageRow key={app.packageName} app={app} minutes={minutes} fraction={minutes / most} />
            ))}
          </View>
        )
      ) : null}
    </View>
  );
}

function UsageRow({ app, minutes, fraction }: { app: InstalledApp; minutes: number; fraction: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const iconUri = useResolvedAppIcon(app.packageName, app.iconUri);
  return (
    <View style={styles.row}>
      {iconUri ? <Image source={{ uri: iconUri }} style={styles.icon} contentFit="contain" transition={0} /> : <View style={styles.icon} />}
      <View style={styles.rowText}>
        <View style={styles.rowTop}>
          <Text style={[styles.name, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
            {app.label}
          </Text>
          <Text style={[styles.minutes, { color: colors.textMuted, fontFamily: fonts.medium }]}>{formatMinutes(minutes)}</Text>
        </View>
        <View style={[styles.track, { backgroundColor: colors.borderStrong }]}>
          <View style={[styles.fill, { width: `${Math.max(4, fraction * 100)}%`, backgroundColor: colors.accent }]} />
        </View>
      </View>
    </View>
  );
}

function ScreenTimeSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as ScreenTimeData;
  const colors = useColors();
  const fonts = useFontFamily();
  const count = data.count ?? DEFAULT_COUNT;
  return (
    <SettingRow label="Apps listed">
      {COUNTS.map((n) => (
        <SmallButton key={n} selected={count === n} onPress={() => update({ count: n })}>
          <Text style={[styles.buttonLabel, { color: count === n ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{n}</Text>
        </SmallButton>
      ))}
    </SettingRow>
  );
}

/** Pinned to Tiles: "Screen time: 2h 14m". */
function ScreenTimePinned({ card }: { card: RootCard }) {
  const { total } = useScreenTime(1);
  // Tap: on to the card itself, open on Root.
  const open = () => {
    useUiStore.getState().setCurrentPage(PageId.Root);
    useRootStore.getState().setCollapsed(card.id, false);
    useRootStore.getState().setFocusCard(card.id);
  };
  return <PinnedLine name="Screen time" info={`${formatMinutes(total)} today`} fraction={null} onPress={open} />;
}

/** Today's total straight from the shared numbers - for summaries and the command line, outside React. */
export function screenTimeToday(): number {
  return Object.values(useUsageStore.getState().minutesByPackage).reduce((sum, minutes) => sum + minutes, 0);
}

export const screenTimeWidget: WidgetDefinition = {
  type: 'screentime',
  half: true,
  name: 'Screen time',
  Icon: Hourglass,
  title: () => 'Screen time',
  Body: ScreenTimeBody,
  Settings: ScreenTimeSettings,
  Pinned: ScreenTimePinned,
  summary: () => `${formatMinutes(screenTimeToday())} today`,
};

const styles = createStyles({
  gap: {
    gap: 14,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerCol: {
    flex: 1,
  },
  // Same size and font padding as the card title beside it, so the two share one centre line.
  topNarrow: {
    gap: 2,
  },
  totalNarrow: {
    fontSize: 36,
    lineHeight: 40,
  },
  total: {
    fontSize: 26,
    letterSpacing: -0.3,
    includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
  },
  access: {
    alignSelf: 'flex-start',
    paddingHorizontal: 18,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accessLabel: {
    fontSize: 14,
  },
  list: {
    gap: 12,
  },
  caption: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  icon: {
    width: 34,
    height: 34,
  },
  rowText: {
    flex: 1,
    gap: 6,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  name: {
    flex: 1,
    fontSize: 15,
  },
  minutes: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  track: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    borderRadius: 2,
  },
  buttonLabel: {
    fontSize: 14,
  },
});
