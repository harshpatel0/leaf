import { LocateFixed, Mountain, Navigation } from 'lucide-react-native';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PageId } from '@/consts/pages';
import type { RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Chip, ChipRow, SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { GPS_MAP_CREDIT, GpsMap } from '@/root/widgets/gps/GpsMap';
import { compassPoint, refreshPlaceName, toKmh, useGpsFollow, useGpsStore } from '@/root/widgets/gps/gpsStore';
import { useNearbyFlights } from '@/root/widgets/gps/useNearbyFlights';
import { PressableSurface, Surface } from '@/ui/Surface';

interface GpsData {
  /** Speed in km/h (default) or mph. */
  units?: 'kmh' | 'mph';
  /** Draw aircraft near you on the map (asks a flight tracker, sending your position). */
  flights?: boolean;
}

/** Slower than this it counts as standing still (a GPS drifts a little at rest). */
const MOVING_KMH = 2.5;

const speedOf = (metresPerSecond: number, units: GpsData['units']) => {
  const kmh = toKmh(metresPerSecond);
  return units === 'mph' ? kmh * 0.621371 : kmh;
};

/**
 * GPS: where you are, on a map that is the card. It follows you - close in when you're still, pulling out as you
 * speed up - with your speed in a pill along the bottom.
 */
function GpsBody({ card, expanded, fullscreen, header }: WidgetBodyProps) {
  const data = card.data as GpsData;
  const colors = useColors();
  const fonts = useFontFamily();
  const compact = useUiStore((state) => state.compactCards);
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  const appActive = useAppActive();
  // Listens to the GPS only while the card is on screen.
  const active = appActive && (onRoot || fullscreen);
  const { status, ask } = useGpsFollow(active);
  const fix = useGpsStore((state) => state.fix);
  const place = useGpsStore((state) => state.place);
  const flights = useNearbyFlights(active && status === 'ready' && data.flights === true);

  useEffect(() => {
    if (active && fix) void refreshPlaceName(fix);
  }, [active, fix]);

  const units = data.units ?? 'kmh';
  const speed = fix ? speedOf(fix.speed, units) : 0;
  const moving = !!fix && toKmh(fix.speed) >= MOVING_KMH;
  const bleed = fullscreen ? styles.bleedFull : compact ? styles.bleedCompact : styles.bleed;
  const height = fullscreen ? undefined : expanded ? 310 : 170;

  return (
    <View style={[styles.frame, fullscreen ? styles.frameFull : { height }]}>
      <GpsMap fix={fix} flights={flights} style={bleed} />

      <View style={styles.top}>{header}</View>
      {place && status === 'ready' ? (
        <Text style={[styles.place, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {place}
        </Text>
      ) : null}

      {status !== 'ready' ? (
        <View style={styles.centre}>
          <LocateFixed size={22} color={colors.textMuted} />
          <Text style={[styles.hint, { color: colors.textMuted, fontFamily: fonts.medium }]}>
            {status === 'denied' ? 'Location is off for Leaf - allow it in Android’s settings' : status === 'needs' ? 'Allow location to follow you on the map' : 'Finding you…'}
          </Text>
          {status === 'needs' ? (
            <PressableSurface material="accent" radius={18} style={styles.allow} onPress={ask}>
              <Text style={[styles.allowText, { color: colors.accentInk, fontFamily: fonts.bold }]}>Allow location</Text>
            </PressableSurface>
          ) : null}
        </View>
      ) : null}

      <View style={styles.bottom}>
        <Surface material="card" radius={999} style={styles.pill}>
          {moving ? (
            <>
              <Text style={[styles.speed, { color: colors.accent, fontFamily: fonts.heavy }]}>{Math.round(speed)}</Text>
              <Text style={[styles.unit, { color: colors.textMuted, fontFamily: fonts.medium }]}>{units === 'mph' ? 'mph' : 'km/h'}</Text>
            </>
          ) : (
            <Text style={[styles.still, { color: colors.text, fontFamily: fonts.semibold }]}>{fix ? 'Standing still' : 'No fix yet'}</Text>
          )}
        </Surface>
        {expanded || fullscreen ? (
          <View style={styles.side}>
            {fix?.heading != null ? (
              <Surface material="card" radius={999} style={styles.smallPill}>
                <Navigation size={12} color={colors.accent} />
                <Text style={[styles.smallText, { color: colors.text, fontFamily: fonts.medium }]}>{compassPoint(fix.heading)}</Text>
              </Surface>
            ) : null}
            {fix?.altitude != null ? (
              <Surface material="card" radius={999} style={styles.smallPill}>
                <Mountain size={12} color={colors.textMuted} />
                <Text style={[styles.smallText, { color: colors.text, fontFamily: fonts.medium }]}>{Math.round(fix.altitude)} m</Text>
              </Surface>
            ) : null}
            {fix?.accuracy != null ? (
              <Surface material="card" radius={999} style={styles.smallPill}>
                <Text style={[styles.smallText, { color: colors.textMuted, fontFamily: fonts.medium }]}>±{Math.round(fix.accuracy)} m</Text>
              </Surface>
            ) : null}
          </View>
        ) : null}
      </View>
      <Text style={[styles.credit, { color: colors.textFaint, fontFamily: fonts.regular }]}>{GPS_MAP_CREDIT}</Text>
    </View>
  );
}

function GpsSettings({ card, update }: WidgetSettingsProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const data = card.data as GpsData;
  const flights = data.flights === true;
  return (
    <>
      <ChipRow label="Speed in">
        <Chip label="km/h" selected={(data.units ?? 'kmh') === 'kmh'} onPress={() => update({ units: 'kmh' })} />
        <Chip label="mph" selected={data.units === 'mph'} onPress={() => update({ units: 'mph' })} />
      </ChipRow>
      <SettingRow label="Nearby flights">
        <SmallButton selected={flights} onPress={() => update({ flights: !flights })}>
          <Text style={[styles.buttonLabel, { color: flights ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{flights ? 'On' : 'Off'}</Text>
        </SmallButton>
      </SettingRow>
      <Text style={[styles.settingHint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        {flights
          ? 'Planes within about 30 nautical miles show on the map with where they’re going, where from, and their flight code. This asks the free adsb.lol and adsb.fi trackers about every 20 seconds, which sends them where you are.'
          : 'Draw planes near you on the map - where they’re going, where from, and their code. Asks the free adsb.lol and adsb.fi trackers, which sends them where you are.'}
      </Text>
      <Text style={[styles.settingHint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        The map is OpenStreetMap’s. Your position stays on this phone otherwise, and the card only listens to the GPS while it’s on screen.
      </Text>
    </>
  );
}

export const gpsWidget: WidgetDefinition = {
  type: 'gps',
  name: 'GPS',
  Icon: LocateFixed,
  title: () => 'GPS',
  Body: GpsBody,
  Settings: GpsSettings,
  // Listens to the GPS and (if asked) a flight tracker: can be switched off, and put to sleep when idle.
  polls: true,
  summary: (card: RootCard) => {
    const { fix, place } = useGpsStore.getState();
    const units = (card.data as GpsData).units ?? 'kmh';
    if (!fix) return 'Where you are';
    const kmh = toKmh(fix.speed);
    const state = kmh >= MOVING_KMH ? `${Math.round(speedOf(fix.speed, units))} ${units === 'mph' ? 'mph' : 'km/h'}` : 'Standing still';
    return place ? `${state} · ${place}` : state;
  },
};

const styles = StyleSheet.create({
  frame: {
    justifyContent: 'space-between',
  },
  frameFull: {
    flex: 1,
    minHeight: 560,
  },
  // The map fills the whole card behind everything (the card's padding is 20 / 18, compact 16 / 12).
  bleed: { position: 'absolute', left: -20, right: -20, top: -18, bottom: -18 },
  bleedCompact: { position: 'absolute', left: -16, right: -16, top: -12, bottom: -12 },
  bleedFull: { position: 'absolute', left: -20, right: -20, top: -8, bottom: -32 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  place: {
    position: 'absolute',
    top: 34,
    left: 0,
    right: 0,
    fontSize: 12,
  },
  centre: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  hint: {
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: 30,
  },
  allow: {
    paddingHorizontal: 18,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allowText: {
    fontSize: 14,
  },
  bottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 8,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    paddingHorizontal: 20,
    paddingVertical: 9,
  },
  speed: {
    fontSize: 30,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  unit: {
    fontSize: 13,
  },
  still: {
    fontSize: 15,
  },
  side: {
    flexDirection: 'row',
    gap: 6,
    flexShrink: 1,
  },
  smallPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  smallText: {
    fontSize: 12,
  },
  credit: {
    position: 'absolute',
    right: 0,
    top: 4,
    fontSize: 8,
    opacity: 0.7,
  },
  buttonLabel: {
    fontSize: 14,
  },
  settingHint: {
    fontSize: 12,
    lineHeight: 17,
    paddingVertical: 4,
  },
});
