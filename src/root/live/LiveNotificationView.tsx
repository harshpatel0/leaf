import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNowSeconds } from '@/hooks/useNow';
import { invokeNotificationAction, openNotification, type NativeLiveNotification } from '@/native/notifications';
import { ProgressFill } from '@/ui/ProgressFill';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { pad } from '@/utils/formatTime';
import { rightClick } from '@/utils/rightClick';


/** A notification chronometer (call length, stopwatch, countdown), ticking each second. */
function useChronometer(item: NativeLiveNotification): string | null {
  const now = useNowSeconds(item.usesChronometer);
  if (!item.usesChronometer) return null;
  const seconds = Math.max(0, Math.floor((item.chronometerCountDown ? item.when - now : now - item.when) / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(seconds % 60)}` : `${m}:${pad(seconds % 60)}`;
}

/**
 * One live notification, laid out from what it carries - never from which app
 * it is: segments → a segmented bar (Android 16 live updates), progress → a
 * bar with a percentage, a timer → a ticking clock. Tap to open it; its action
 * buttons sit underneath.
 */
export function LiveNotificationView({ item, compact = false, barBelow = false }: { item: NativeLiveNotification; compact?: boolean; /** The caller draws the progress bar (see LiveProgressBar), e.g. along the card's bottom edge. */ barBelow?: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const appIcon = useInstalledAppsStore((state) => state.apps.find((app) => app.packageName === item.packageName)?.iconUri ?? null);
  const clock = useChronometer(item);
  const [confirmHide, setConfirmHide] = useState(false);
  const icon = item.iconUri ?? appIcon;

  const max = item.progressMax ?? 0;
  const hasProgress = item.progressIndeterminate || (item.progress !== null && max > 0);
  const percent = hasProgress && !item.progressIndeterminate ? Math.round(((item.progress ?? 0) / max) * 100) : null;

  return (
    <View style={styles.gap}>
      {/* Who is broadcasting it: small and quiet, top left - not a card header. */}
      {!compact ? (
        <View style={styles.from}>
          {appIcon ? <Image source={{ uri: appIcon }} style={styles.fromIcon} contentFit="cover" transition={0} /> : null}
          <Text style={[styles.fromName, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
            {item.appLabel}
          </Text>
        </View>
      ) : null}
      <Pressable
        onPress={() => {
          haptics.step();
          void openNotification(item.key);
        }}
        // Hold: offer to keep this app off the Live card.
        {...rightClick(compact ? undefined : () => setConfirmHide(true))}
        onLongPress={
          compact
            ? undefined
            : () => {
                haptics.grow();
                setConfirmHide(true);
              }
        }
        style={styles.top}
      >
        <View style={styles.text}>
          {/* "Uber: Your driver is shortly arriving" - who's talking, then what it says. */}
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }]} numberOfLines={compact ? 1 : 3}>
            {compact ? `${item.appLabel}: ${item.title}` : item.title}
          </Text>
          {item.text && !compact ? (
            <Text style={[styles.body, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={3}>
              {item.text}
            </Text>
          ) : null}
          {item.subText && !compact ? (
            <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
              {item.subText}
            </Text>
          ) : null}
        </View>
        {icon ? <Image source={{ uri: icon }} style={styles.icon} contentFit="cover" transition={0} /> : null}
      </Pressable>

      {clock || percent !== null ? (
        <Text style={[styles.clock, { color: colors.accentText, fontFamily: fonts.bold }]}>{clock ?? `${percent}%`}</Text>
      ) : null}

      {barBelow ? null : <LiveProgressBar item={item} />}

      {confirmHide ? (
        <View style={styles.actions}>
          <PressableSurface
            material="accent"
            radius={17}
            style={styles.action}
            onPress={() => {
              haptics.step();
              useUiStore.getState().hideFromLive(item.packageName);
            }}
          >
            <Text style={[styles.actionLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]} numberOfLines={1}>
              Hide {item.appLabel} from Live
            </Text>
          </PressableSurface>
          <PressableSurface material="inset" radius={17} style={styles.cancel} onPress={() => setConfirmHide(false)}>
            <Text style={[styles.actionLabel, { color: colors.text, fontFamily: fonts.medium }]}>Cancel</Text>
          </PressableSurface>
        </View>
      ) : !compact && item.actions.length > 0 ? (
        <View style={styles.actions}>
          {item.actions.slice(0, 3).map((action) => (
            <PressableSurface
              key={action.index}
              material="card"
              radius={17}
              style={styles.action}
              onPress={() => {
                haptics.step();
                void invokeNotificationAction(item.key, action.index);
              }}
            >
              <Text style={[styles.actionLabel, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
                {action.title}
              </Text>
            </PressableSurface>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The progress bar: segmented for Android 16 live updates, else a single bar. Nothing when there is no progress. */
export function LiveProgressBar({ item }: { item: NativeLiveNotification }) {
  const colors = useColors();
  const max = item.progressMax ?? 0;
  const hasProgress = item.progressIndeterminate || (item.progress !== null && max > 0);
  if (item.segments && item.segments.length > 1) return <SegmentBar item={item} />;
  if (!hasProgress) return null;
  if (!item.progressIndeterminate) return <ThinBar fraction={(item.progress ?? 0) / max} />;
  return (
    <View style={[styles.track, { backgroundColor: colors.borderStrong }]}>
      <View style={[styles.fill, { backgroundColor: colors.accent, width: '35%' }]} />
    </View>
  );
}

/** How far along something is, from 0 to 1. */
export function ThinBar({ fraction }: { fraction: number }) {
  const colors = useColors();
  return (
    <View style={[styles.track, { backgroundColor: colors.borderStrong }]}>
      <ProgressFill fraction={fraction} color={colors.accent} style={styles.fill} />
    </View>
  );
}

/** Android 16 live-update segments (e.g. ordered → cooking → on its way), filled up to the progress. */
function SegmentBar({ item }: { item: NativeLiveNotification }) {
  const colors = useColors();
  const segments = item.segments ?? [];
  const total = segments.reduce((sum, s) => sum + s.length, 0) || 1;
  let start = 0;
  return (
    <View style={styles.segments}>
      {segments.map((segment, i) => {
        const from = start;
        start += segment.length;
        const filled = Math.min(1, Math.max(0, ((item.progress ?? 0) - from) / segment.length));
        return (
          <View key={i} style={[styles.segment, { flex: segment.length / total, backgroundColor: colors.borderStrong }]}>
            <ProgressFill fraction={filled} color={colors.accent} style={styles.fill} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: {
    gap: 12,
  },
  from: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    opacity: 0.6,
  },
  fromIcon: {
    width: 14,
    height: 14,
    borderRadius: 4,
  },
  fromName: {
    flexShrink: 1,
    fontSize: 11,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 14,
  },
  text: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 22,
    lineHeight: 27,
    letterSpacing: -0.2,
  },
  sub: {
    fontSize: 12,
  },
  body: {
    fontSize: 14,
    lineHeight: 19,
  },
  clock: {
    fontSize: 28,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  track: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 2,
  },
  segments: {
    flexDirection: 'row',
    gap: 4,
  },
  segment: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  action: {
    flex: 1,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  cancel: {
    height: 34,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontSize: 13,
  },
});
