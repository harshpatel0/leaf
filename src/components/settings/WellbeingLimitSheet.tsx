import { Pressable, ScrollView, Text, View } from 'react-native';

import { useInstalledAppsStore } from '@/data/installedAppsStore';
import {
  DEFAULT_LIMIT,
  STRICT_GAP_MINUTES,
  STRICT_WINDOW_CHOICES,
  useWellbeingStore,
  type LimitMode,
} from '@/data/wellbeingStore';
import { useAppUsageMinutes, useUsageShare } from '@/data/usageStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { createStyles } from '@/ui/styles';

const MINUTE_CHOICES = [0, 5, 10, 15, 30, 45, 60, 90, 120, 180];
const WAIT_CHOICES = [10, 15, 30, 60];

function minutesText(minutes: number, zero = 'Always'): string {
  if (minutes === 0) return zero;
  if (minutes < 60) return `${minutes} min`;
  return minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes / 60} h`;
}

/** Edit one app's limit: strict or gentle, how much a day, and (gentle) how long it waits. */
export function WellbeingLimitSheet({ packageName, onClose }: { packageName: string | null; onClose: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const app = useInstalledAppsStore((state) => state.apps.find((a) => a.packageName === packageName));
  const saved = useWellbeingStore((state) => (packageName ? state.limits[packageName] : undefined));
  const limit = saved ?? DEFAULT_LIMIT;
  const used = useAppUsageMinutes(packageName ?? '');
  const share = useUsageShare(packageName ?? '');

  const update = (patch: Partial<typeof limit>) => {
    if (!packageName) return;
    haptics.step();
    useWellbeingStore.getState().setLimit(packageName, { ...limit, ...patch });
  };

  const modes: { value: LimitMode; label: string; description: string }[] = [
    {
      value: 'gentle',
      label: 'Gentle',
      description: 'No limit. Once your free time is used, you pause for a moment before the app opens, every time',
    },
    {
      value: 'strict',
      label: 'Strict',
      description: `Once you've used up the day's limit, it opens for a few minutes at a time, once every ${STRICT_GAP_MINUTES} minutes`,
    },
  ];

  return (
    <Sheet visible={packageName !== null} onClose={onClose} title={app?.label ?? 'App limit'}>
      <ScrollView style={styles.body} contentContainerStyle={styles.content}>
        <Text style={[styles.usage, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          {`Today: ${Math.round(used)} min · ${share}% of your phone time`}
        </Text>
        <Text style={[styles.header, { color: colors.textFaint, fontFamily: fonts.medium }]}>Mode</Text>
        {modes.map((mode) => {
          const on = limit.mode === mode.value;
          return (
            <Pressable key={mode.value} onPress={() => update({ mode: mode.value })} style={styles.modeRow}>
              <View style={styles.modeText}>
                <Text style={[styles.modeLabel, { color: colors.text, fontFamily: fonts.regular }]}>{mode.label}</Text>
                <Text style={[styles.modeDescription, { color: colors.textFaint, fontFamily: fonts.regular }]}>
                  {mode.description}
                </Text>
              </View>
              <View style={[styles.radio, { borderColor: on ? colors.accent : colors.textFaint }]}>
                {on ? <View style={[styles.radioDot, { backgroundColor: colors.accent }]} /> : null}
              </View>
            </Pressable>
          );
        })}

        <Text style={[styles.header, { color: colors.textFaint, fontFamily: fonts.medium }]}>
          {limit.mode === 'strict' ? 'Free time each day before it stops' : 'Free time each day before it pauses you'}
        </Text>
        <View style={styles.chips}>
          {MINUTE_CHOICES.map((minutes) => (
            <Chip key={minutes} label={minutesText(minutes, limit.mode === 'strict' ? 'Always' : 'None')} on={limit.minutes === minutes} onPress={() => update({ minutes })} />
          ))}
        </View>

        {limit.mode === 'strict' ? (
          <>
            <Text style={[styles.header, { color: colors.textFaint, fontFamily: fonts.medium }]}>Then it opens for</Text>
            <View style={styles.chips}>
              {STRICT_WINDOW_CHOICES.map((minutes) => (
                <Chip key={minutes} label={`${minutes} min`} on={limit.windowMinutes === minutes} onPress={() => update({ windowMinutes: minutes })} />
              ))}
            </View>
          </>
        ) : (
          <>
            <Text style={[styles.header, { color: colors.textFaint, fontFamily: fonts.medium }]}>Wait before opening</Text>
            <View style={styles.chips}>
              {WAIT_CHOICES.map((seconds) => (
                <Chip
                  key={seconds}
                  label={`${seconds} sec`}
                  on={limit.waitSeconds === seconds}
                  onPress={() => update({ waitSeconds: seconds })}
                />
              ))}
            </View>
          </>
        )}

        <View style={styles.footer}>
          {!saved ? (
            <PressableSurface
              material="accent"
              radius={24}
              style={styles.button}
              onPress={() => packageName && useWellbeingStore.getState().setLimit(packageName, limit)}
            >
              <Text style={[styles.buttonText, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Set this limit</Text>
            </PressableSurface>
          ) : (
            <PressableSurface
              material="inset"
              radius={24}
              style={styles.button}
              onPress={() => {
                if (packageName) useWellbeingStore.getState().removeLimit(packageName);
                onClose();
              }}
            >
              <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.semibold }]}>Remove limit</Text>
            </PressableSurface>
          )}
        </View>
      </ScrollView>
    </Sheet>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <PressableSurface material={on ? 'accent' : 'inset'} radius={18} onPress={onPress} style={styles.chip}>
      <Text style={[styles.chipText, { color: on ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{label}</Text>
    </PressableSurface>
  );
}

const styles = createStyles({
  body: { maxHeight: 520 },
  content: { paddingHorizontal: 20, paddingBottom: 8 },
  header: {
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingTop: 16,
    paddingBottom: 8,
  },
  modeRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12 },
  modeText: { flex: 1, gap: 2 },
  modeLabel: { fontSize: 16 },
  modeDescription: { fontSize: 12 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  usage: { fontSize: 13, paddingTop: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { height: 36, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 14 },
  footer: { paddingTop: 22 },
  button: { height: 48, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 15 },
});
