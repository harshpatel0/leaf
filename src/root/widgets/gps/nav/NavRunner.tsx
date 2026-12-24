import * as Speech from 'expo-speech';
import { useEffect, useRef } from 'react';

import { useAppActive } from '@/hooks/useAppActive';
import { fetchCameras, fetchNavRoutes } from '@/root/widgets/gps/nav/api';
import { announcement, arrived, limitAt, nextStep, offRouteMetres, remaining, snapToRoute, warnAt, type Announced } from '@/root/widgets/gps/nav/engine';
import { EMPTY_LIVE, useNavLive, useNavStore } from '@/root/widgets/gps/nav/navStore';
import { useLocationFollow, useLocationStore } from '@/location/locationStore';
import { haptics } from '@/utils/haptics';

/** Fixes this many in a row off the route start a reroute (one stray fix in a tunnel mustn't). */
const OFF_FIXES = 3;
/** No new reroute sooner than this after the last. */
const REROUTE_GAP_MS = 15_000;
/** Traffic is checked this often, and a quicker way is taken if it saves this much. */
const TRAFFIC_CHECK_MS = 5 * 60_000;
const WORTH_SWITCHING_S = 120;
/** A fix older than this is ignored (the GPS went quiet). */
const STALE_MS = 10_000;

/** Says it now, cutting off what's being said - or `after` that, when both matter. */
function say(text: string, after = false): void {
  if (!text || !useNavStore.getState().voice) return;
  if (!after) void Speech.stop();
  Speech.speak(text, { language: 'en-GB', rate: 1.0 });
}

/**
 * Drives the navigation: follows the GPS while a route is set (on any page, while Leaf is in front), works out
 * where you are on the route, speaks the next turn, notices when you've left the route and finds a new one,
 * checks traffic now and then for a quicker way, and ends it when you arrive. Draws nothing; the card and the
 * strip read what it keeps in `useNavLive`.
 */
export function NavRunner() {
  const active = useNavStore((s) => s.active);
  const appActive = useAppActive();
  useLocationFollow(!!active && appActive);
  const fix = useLocationStore((s) => s.fix);

  const routeId = active?.route.id ?? null;
  const hint = useRef(0);
  const offCount = useRef(0);
  const announced = useRef<Announced>({ step: -1, stage: 'none' });
  const camerasSaid = useRef(new Set<number>());
  const lastReroute = useRef(0);
  const rerouting = useRef(false);
  const camerasTried = useRef(new Set<string>());

  // A new route (or none): start the bookkeeping over.
  useEffect(() => {
    hint.current = 0;
    offCount.current = 0;
    announced.current = { step: -1, stage: 'none' };
    camerasSaid.current = new Set();
    if (!routeId) useNavLive.setState(EMPTY_LIVE);
  }, [routeId]);

  // Fixed cameras along a new route, when warnings are on.
  const cameraWarnings = useNavStore((s) => s.cameraWarnings);
  useEffect(() => {
    if (!active || !cameraWarnings || active.cameras.length > 0 || camerasTried.current.has(active.route.id)) return;
    camerasTried.current.add(active.route.id);
    const { route } = active;
    fetchCameras(route)
      .then((cameras) => {
        if (useNavStore.getState().active?.route.id === route.id) useNavStore.getState().swapRoute(route, cameras);
      })
      .catch(() => {
        // No cameras this drive: it's a bonus, not the route.
      });
  }, [active, cameraWarnings]);

  const reroute = (from: [number, number]) => {
    const nav = useNavStore.getState().active;
    if (!nav || rerouting.current) return;
    rerouting.current = true;
    lastReroute.current = Date.now();
    useNavLive.setState({ rerouting: true, problem: null });
    say('Rerouting');
    fetchNavRoutes(from, [nav.dest.lat, nav.dest.lon], 0)
      .then((routes) => {
        if (useNavStore.getState().active?.dest !== nav.dest) return;
        useNavStore.getState().swapRoute(routes[0], []);
      })
      .catch((e: Error) => useNavLive.setState({ problem: e.message }))
      .finally(() => {
        rerouting.current = false;
        useNavLive.setState({ rerouting: false });
      });
  };

  // Each fix: where on the route, what's next, what to say.
  useEffect(() => {
    if (!active || !fix || Date.now() - fix.at > STALE_MS) return;
    const { route } = active;
    const snap = snapToRoute(route, [fix.lat, fix.lon], hint.current);
    if (!snap) return;

    if (snap.away > offRouteMetres(fix.accuracy)) {
      offCount.current += 1;
      if (offCount.current >= OFF_FIXES && Date.now() - lastReroute.current > REROUTE_GAP_MS) reroute([fix.lat, fix.lon]);
      return;
    }
    offCount.current = 0;
    hint.current = snap.offset;

    const left = remaining(route, snap.offset);
    if (snap.offset > route.cum[route.cum.length - 1] - 120 && arrived(left.metres, fix.speed)) {
      say('You have arrived');
      haptics.success();
      useNavStore.getState().stop();
      return;
    }

    const next = nextStep(route, snap.offset);
    const said = announcement(next, fix.speed, announced.current);
    if (said) {
      announced.current = said.made;
      if (said.say) {
        say(said.say);
        haptics.grow();
      }
    }

    // A fixed camera coming up: said once, and shown while it's within reach.
    let cameraAhead: { metres: number; kmh: number | null } | null = null;
    if (useNavStore.getState().cameraWarnings) {
      const camera = active.cameras.find((c) => c.offset > snap.offset && c.offset - snap.offset <= Math.max(500, warnAt(fix.speed)));
      if (camera) {
        cameraAhead = { metres: camera.offset - snap.offset, kmh: camera.kmh };
        if (!camerasSaid.current.has(camera.id)) {
          camerasSaid.current.add(camera.id);
          // After the turn, which can be announced on this same fix.
          say('Speed camera ahead', true);
        }
      }
    }

    useNavLive.setState({
      offset: snap.offset,
      metresLeft: left.metres,
      secondsLeft: left.seconds,
      nextIndex: next?.index ?? null,
      nextMetres: next?.metres ?? null,
      limitKmh: limitAt(route, snap.offset),
      cameraAhead,
      problem: null,
    });
  }, [fix, active]);

  // Traffic changes: now and then ask for the best way from here, and take it if it's clearly quicker.
  useEffect(() => {
    if (!routeId || !appActive) return;
    const timer = setInterval(() => {
      const nav = useNavStore.getState().active;
      const here = useLocationStore.getState().fix;
      if (!nav || !here || rerouting.current) return;
      const left = useNavLive.getState().secondsLeft;
      fetchNavRoutes([here.lat, here.lon], [nav.dest.lat, nav.dest.lon], 0)
        .then((routes) => {
          const best = routes[0];
          if (useNavStore.getState().active?.route.id !== nav.route.id || best.seconds + WORTH_SWITCHING_S >= left) return;
          useNavStore.getState().swapRoute(best, []);
          say(`Faster route found, saving ${Math.round((left - best.seconds) / 60)} minutes`);
        })
        .catch(() => {
          // Keeps the route it has.
        });
    }, TRAFFIC_CHECK_MS);
    return () => clearInterval(timer);
  }, [routeId, appActive]);

  // Stopped: no more talking.
  useEffect(() => {
    if (!active) void Speech.stop();
  }, [active]);

  return null;
}
