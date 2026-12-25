import { MapPin, Navigation, Search, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { newId } from '@/utils/newId';
import { useServiceKey } from '@/data/connectionsStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { ConnectionsRow } from '@/root/settingsParts';
import { useLocationStore } from '@/location/locationStore';
import { fetchNavRoutes } from '@/root/widgets/gps/nav/api';
import { tagged } from '@/data/requestLog';
import { clockText, minutesText, shortDistance, type NavRoute } from '@/root/widgets/gps/nav/engine';
import { useNavStore } from '@/root/widgets/gps/nav/navStore';
import type { Spot } from '@/root/widgets/traffic/api';
import { resolveSuggestion, suggestPlaces, type Suggestion } from '@/root/widgets/traffic/places';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';


/**
 * Tapping Go on the GPS card: where to (a search as you type), then the ways there with live traffic to pick from.
 * Picking one starts the navigation.
 */
export function NavSheet({ visible, onClose, onStarted }: { visible: boolean; onClose: () => void; onStarted: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const tomtom = useServiceKey('tomtom');
  const now = useNow();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Suggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [dest, setDest] = useState<Spot | null>(null);
  const [routes, setRoutes] = useState<NavRoute[] | null>(null);
  const [planning, setPlanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = useRef(newId());
  /** Which pick is being planned: changing your mind (or closing the sheet) drops the one before. */
  const plan = useRef(0);

  // A fresh sheet each time it opens.
  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setResults([]);
    setDest(null);
    setRoutes(null);
    setError(null);
    plan.current += 1;
    setPlanning(false);
  }, [visible]);

  useEffect(() => {
    if (dest || query.trim().length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      const fix = useLocationStore.getState().fix;
      setSearching(true);
      tagged({ card: 'gps', invocation: 'manual' }, () => suggestPlaces(query, fix ? [fix.lat, fix.lon] : null, null, session.current))
        .then((found) => {
          if (cancelled) return;
          setResults(found);
        })
        .catch((e: Error) => !cancelled && setError(e.message))
        .finally(() => !cancelled && setSearching(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, dest]);

  const choose = (s: Suggestion) => {
    haptics.step();
    const fix = useLocationStore.getState().fix;
    if (!fix) {
      setError('Waiting for your location - try again in a moment');
      return;
    }
    const mine = ++plan.current;
    setPlanning(true);
    setError(null);
    resolveSuggestion(s, null, session.current)
      .then(async (spot) => {
        if (plan.current !== mine) return;
        setDest(spot);
        const found = await tagged({ card: 'gps', invocation: 'manual' }, () => fetchNavRoutes([fix.lat, fix.lon], [spot.lat, spot.lon]));
        if (plan.current === mine) setRoutes(found);
      })
      .catch((e: Error) => {
        if (plan.current !== mine) return;
        setDest(null);
        setError(e.message);
      })
      .finally(() => plan.current === mine && setPlanning(false));
  };

  const go = (route: NavRoute) => {
    if (!dest) return;
    haptics.success();
    useNavStore.getState().start({ dest, route, cameras: [] });
    onStarted();
    onClose();
  };

  const fastest = routes?.[0]?.seconds ?? 0;

  return (
    <Sheet visible={visible} onClose={onClose} title={dest ? `To ${dest.name}` : 'Where to?'}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {!tomtom ? (
          <View style={styles.hintBlock}>
            <Text style={[styles.hint, { color: colors.textMuted, fontFamily: fonts.regular }]}>
              Navigation plans its routes with TomTom (free). Add your key once - the Traffic card uses the same one.
            </Text>
            <ConnectionsRow services={['tomtom']} />
          </View>
        ) : null}

        {!dest ? (
          <Surface material="inset" radius={17} style={styles.search}>
            <Search size={15} color={colors.textMuted} />
            <TextInput
              value={query}
              onChangeText={(text) => {
                setQuery(text);
                // Not when a search succeeds: one runs again when planning a route fails, and would wipe the reason.
                setError(null);
              }}
              placeholder="Search for a place or address"
              placeholderTextColor={colors.textFaint}
              autoCorrect={false}
              autoFocus
              style={[styles.input, { color: colors.text, fontFamily: fonts.medium }]}
            />
            {searching || planning ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
          </Surface>
        ) : (
          <Pressable
            onPress={() => {
              plan.current += 1;
              setPlanning(false);
              setDest(null);
              setRoutes(null);
            }}
            style={styles.changeRow}
          >
            <MapPin size={15} color={colors.accent} />
            <Text style={[styles.changeText, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
              {dest.detail ? `${dest.name}${GAP}${dest.detail}` : dest.name}
            </Text>
            <X size={14} color={colors.textMuted} />
          </Pressable>
        )}

        {error ? <Text style={[styles.error, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null}

        {!dest
          ? results.map((s) => (
              <Pressable
                key={s.id}
                onPress={() => choose(s)}
                style={({ pressed }) => [styles.result, { borderTopColor: colors.border }, pressed && { backgroundColor: colors.tilePressed }]}
              >
                <MapPin size={15} color={colors.textMuted} />
                <View style={styles.resultText}>
                  <Text style={[styles.resultName, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
                    {s.name}
                  </Text>
                  {s.detail ? (
                    <Text style={[styles.resultDetail, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
                      {s.detail}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            ))
          : null}

        {planning && dest ? <ActivityIndicator color={colors.textFaint} style={styles.spinner} /> : null}

        {routes?.map((route, i) => {
          const delay = route.freeSeconds ? route.seconds - route.freeSeconds : 0;
          const slower = route.seconds - fastest;
          return (
            <Surface key={route.id} material="inset" radius={20} style={styles.route}>
              <View style={styles.routeMain}>
                <View style={styles.routeTimes}>
                  <Text style={[styles.routeMinutes, { color: i === 0 ? colors.accentText : colors.text, fontFamily: fonts.heavy }]}>{minutesText(route.seconds)}</Text>
                  <Text style={[styles.routeMeta, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
                    {[shortDistance(route.meters), route.via ? `via ${route.via}` : null].filter(Boolean).join(GAP)}
                  </Text>
                  <Text style={[styles.routeMeta, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
                    {[
                      `Arrive ${clockText(now + route.seconds * 1000)}`,
                      i === 0 ? 'Fastest' : slower >= 60 ? `${minutesText(slower)} slower` : null,
                      delay >= 90 ? `${minutesText(delay)} of traffic` : 'Clear roads',
                    ]
                      .filter(Boolean)
                      .join(GAP)}
                  </Text>
                </View>
                <PressableSurface material="accent" radius={999} style={styles.goButton} onPress={() => go(route)}>
                  <Navigation size={15} color={colors.accentInk} />
                  <Text style={[styles.goText, { color: colors.accentInk, fontFamily: fonts.bold }]}>Start</Text>
                </PressableSurface>
              </View>
            </Surface>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  hintBlock: { gap: 8 },
  hint: { fontSize: 13, lineHeight: 18 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 46 },
  input: { flex: 1, fontSize: 15, paddingVertical: 0 },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  changeText: { flex: 1, fontSize: 13 },
  error: { fontSize: 13, paddingVertical: 4 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 4, borderTopWidth: StyleSheet.hairlineWidth },
  resultText: { flex: 1, gap: 1 },
  resultName: { fontSize: 15 },
  resultDetail: { fontSize: 12 },
  spinner: { paddingVertical: 20 },
  route: { padding: 14 },
  routeMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  routeTimes: { flex: 1, gap: 2 },
  routeMinutes: { fontSize: 22 },
  routeMeta: { fontSize: 12.5 },
  goButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, height: 40 },
  goText: { fontSize: 14 },
});
