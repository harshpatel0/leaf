import { LocateFixed, Mountain, Navigation } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageId } from '@/consts/pages';
import { usePinnedStore } from '@/data/pinnedStore';
import type { RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Chip, ChipRow, SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { GPS_MAP_CREDIT, GpsMap, type MapRoute } from '@/root/widgets/gps/GpsMap';
import { refreshPlaceName, useLocationFollow, useLocationStore } from '@/location/locationStore';
import { compassPoint, toKmh } from '@/root/widgets/gps/gpsStore';
import { LimitSign, NavBanner, NavFooter } from '@/root/widgets/gps/nav/NavHud';
import { NavSheet } from '@/root/widgets/gps/nav/NavSheet';
import { useNavLive, useNavStore } from '@/root/widgets/gps/nav/navStore';
import { useNearbyFlights } from '@/root/widgets/gps/useNearbyFlights';
import { PressableSurface, Surface } from '@/ui/Surface';
import { GAP } from '@/utils/gap';

interface GpsData {
  /** Speed in km/h (default) or mph. */
  units?: 'kmh' | 'mph';
  /** Draw aircraft near you on the map (asks a flight tracker, sending your position). */
  flights?: boolean;
}

/** Room above the content in full screen for the close and action buttons that sit over the map. */
const FULL_BAR_SPACE = 56;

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
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  const appActive = useAppActive();
  // Listens to the GPS only while the card is on screen.
  const active = appActive && (onRoot || fullscreen);
  const { status, ask } = useLocationFollow(active);
  const fix = useLocationStore((state) => state.fix);
  const place = useLocationStore((state) => state.place);
  // Approximate still follows you (coarsely); only turning it on and Go need the precise kind.
  const located = status === 'ready' || status === 'approximate';
  const flights = useNearbyFlights(active && located && data.flights === true);

  // Navigating: the route on the map, the next turn on top, the way to go below. Set up by Go.
  const nav = useNavStore((state) => state.active);
  const limitKmh = useNavLive((state) => state.limitKmh);
  const [planning, setPlanning] = useState(false);
  const route = useMemo<MapRoute | null>(() => {
    if (!nav) return null;
    const { points } = nav.route;
    return { runs: nav.route.runs, end: points[points.length - 1], cameras: nav.cameras.map((c): [number, number] => [c.lat, c.lon]) };
  }, [nav]);

  useEffect(() => {
    if (active && fix) void refreshPlaceName(fix);
  }, [active, fix]);

  const units = data.units ?? 'kmh';
  const speed = fix ? speedOf(fix.speed, units) : 0;
  const moving = !!fix && toKmh(fix.speed) >= MOVING_KMH;
  const bleed = compact ? styles.bleedCompact : styles.bleed;
  // Navigating, the card is most of the screen (it's what you're looking at while you drive); otherwise a map-sized card.
  const height = nav ? Math.max(440, Math.round(screenHeight * 0.62)) : expanded ? 310 : 170;
  const over = !!nav && limitKmh !== null && toKmh(fix?.speed ?? 0) > limitKmh + 2;

  const speedPill = (
      <Surface material="card" radius={999} style={styles.pill}>
        {moving ? (
          <>
            <Text style={[styles.speed, { color: over ? colors.danger : colors.accentText, fontFamily: fonts.heavy }]}>{Math.round(speed)}</Text>
            <Text style={[styles.unit, { color: colors.textMuted, fontFamily: fonts.medium }]}>{units === 'mph' ? 'mph' : 'km/h'}</Text>
          </>
        ) : (
          <Text style={[styles.still, { color: colors.text, fontFamily: fonts.semibold }]}>{fix ? 'Standing still' : 'No fix yet'}</Text>
        )}
      </Surface>
  );

  const map = <GpsMap fix={fix} flights={flights} route={route} style={fullscreen ? StyleSheet.absoluteFill : bleed} />;
  const content = (
    <>

        <View style={styles.top}>{header}</View>
        {nav ? (
          <View style={styles.banner}>
            <NavBanner compact={!expanded && !fullscreen} />
          </View>
        ) : null}
        {!nav && status === 'ready' && (expanded || fullscreen) ? (
          <PressableSurface material="accent" radius={999} style={styles.goTop} onPress={() => setPlanning(true)}>
            <Navigation size={14} color={colors.accentInk} />
            <Text style={[styles.goText, { color: colors.accentInk, fontFamily: fonts.bold }]}>Go</Text>
          </PressableSurface>
        ) : null}
        {!nav && status === 'approximate' ? (
          <PressableSurface material="accent" radius={999} style={styles.goTop} onPress={ask}>
            <LocateFixed size={14} color={colors.accentInk} />
            <Text style={[styles.goText, { color: colors.accentInk, fontFamily: fonts.bold }]}>Allow precise location</Text>
          </PressableSurface>
        ) : null}
        {!nav && place && located ? (
          <Text style={[styles.place, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
            {place}
          </Text>
        ) : null}

        {!located ? (
          <View style={styles.centre}>
            <LocateFixed size={22} color={colors.textMuted} />
            <Text style={[styles.hint, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              {status === 'denied' ? 'Location is off for Leaf - allow it in Android’s settings' : status === 'needs' ? 'Allow precise location to follow you on the map' : 'Finding you…'}
            </Text>
            {status === 'needs' || status === 'denied' ? (
              <PressableSurface material="accent" radius={18} style={styles.allow} onPress={ask}>
                <Text style={[styles.allowText, { color: colors.accentInk, fontFamily: fonts.bold }]}>{status === 'denied' ? 'Open settings' : 'Allow location'}</Text>
              </PressableSurface>
            ) : null}
          </View>
        ) : null}

        <View style={nav ? styles.bottomNav : styles.bottom}>
          {nav ? (
            <View style={styles.speedRow}>
              {speedPill}
              {limitKmh !== null ? <LimitSign kmh={limitKmh} mph={units === 'mph'} /> : null}
            </View>
          ) : (
            speedPill
          )}
          {nav ? (
            <NavFooter />
          ) : expanded || fullscreen ? (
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
        <NavSheet
          visible={planning}
          onClose={() => setPlanning(false)}
          // Navigating isn't a pin: the card stays on Root while it guides you.
          onStarted={() => usePinnedStore.getState().unpinTarget({ kind: 'card', cardId: card.id })}
        />
    </>
  );

  // Full screen is the whole display: the map fills it, behind the status and navigation bars, and the card's own content
  // sits inside the safe area (below the close and action buttons the frame draws on top).
  if (fullscreen) {
    return (
      <View style={styles.edge}>
        {map}
        <View style={[styles.frame, styles.frameInset, { marginTop: insets.top + FULL_BAR_SPACE, marginBottom: insets.bottom + 14 }]}>{content}</View>
      </View>
    );
  }
  return (
    <View style={[styles.frame, { height }]}>
      {map}
      {content}
    </View>
  );
}

function GpsSettings({ card, update }: WidgetSettingsProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const data = card.data as GpsData;
  const flights = data.flights === true;
  const voice = useNavStore((state) => state.voice);
  const cameras = useNavStore((state) => state.cameraWarnings);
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
      <SettingRow label="Spoken directions">
        <SmallButton selected={voice} onPress={() => useNavStore.getState().setVoice(!voice)}>
          <Text style={[styles.buttonLabel, { color: voice ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{voice ? 'On' : 'Off'}</Text>
        </SmallButton>
      </SettingRow>
      <SettingRow label="Speed camera warnings">
        <SmallButton selected={cameras} onPress={() => useNavStore.getState().setCameraWarnings(!cameras)}>
          <Text style={[styles.buttonLabel, { color: cameras ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{cameras ? 'On' : 'Off'}</Text>
        </SmallButton>
      </SettingRow>
      <Text style={[styles.settingHint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Tap Go on the expanded card to get directions (routes, traffic and speed limits come from TomTom - the key Traffic uses). Camera warnings use fixed cameras volunteers have marked on OpenStreetMap: it misses some and knows nothing of mobile ones, and the rules on warnings differ from place to place, so check yours.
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
  // Full screen is the whole display: the map runs behind the status and navigation bars.
  edgeToEdge: true,
  // Listens to the GPS and (if asked) a flight tracker: can be switched off, and put to sleep when idle.
  polls: true,
  summary: (card: RootCard) => {
    const { fix, place } = useLocationStore.getState();
    const units = (card.data as GpsData).units ?? 'kmh';
    if (!fix) return 'Where you are';
    const kmh = toKmh(fix.speed);
    const state = kmh >= MOVING_KMH ? `${Math.round(speedOf(fix.speed, units))} ${units === 'mph' ? 'mph' : 'km/h'}` : 'Standing still';
    return place ? `${state}${GAP}${place}` : state;
  },
};

const styles = StyleSheet.create({
  frame: {
    justifyContent: 'space-between',
  },
  // Full screen: the map is the whole display; the content sits in a frame inset by the safe area.
  edge: {
    flex: 1,
  },
  frameInset: {
    flex: 1,
    marginHorizontal: 20,
  },
  // The map fills the whole card behind everything (the card's padding is 20 / 18, compact 16 / 12).
  bleed: { position: 'absolute', left: -20, right: -20, top: -18, bottom: -18 },
  bleedCompact: { position: 'absolute', left: -16, right: -16, top: -12, bottom: -12 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  banner: {
    position: 'absolute',
    top: 36,
    left: 0,
    right: 0,
  },
  goTop: {
    position: 'absolute',
    top: 20,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 34,
  },
  goText: {
    fontSize: 14,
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
  bottomNav: {
    gap: 8,
    alignItems: 'flex-start',
  },
  speedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
