/**
 * Every card Leaf has, in one long bento box, and all of them work. The page around it does the sliding, and makes room when one opens.
 * What goes over a phone's whole screen (full screen, settings, sheets) comes up as big as a phone, in the part you're looking at.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { startLiveSync } from '@/data/liveStore';
import { useRootStore, type WidgetType } from '@/data/rootStore';
import { startUsageSync } from '@/data/usageStore';
import { CardFrame } from '@/root/CardFrame';
import { WIDGET_ORDER } from '@/root/registry';
import { PortalHost } from '@/ui/Portal';

import { tour } from './phone/tour';

const GAP = 18;
const PAD = 24;
/** Every column is at least this tall, so their edges line up until you open or close something. */
const TALL = 760;
const PHONE = { width: 412, height: 740 };
/** How wide, and what's in it. Two in a row share it. */
const COLUMNS: [number, (WidgetType | [WidgetType, WidgetType])[]][] = [
  [372, ['weather']],
  [372, ['media', 'news']],
  [372, ['gps', 'flight']],
  [372, [['timer', 'stopwatch'], 'calendar', 'no']],
  [372, ['popcorn', 'youtube']],
  [372, ['stocks', 'todo']],
  [372, ['traffic', 'worldtime']],
  [372, ['calculator', 'notes']],
  [372, ['screentime', 'google']],
  [372, ['countdown', 'pocket']],
  [372, ['wikipedia', 'sports']],
  [372, ['converter', 'dictionary']],
  [372, ['duckduckgo', 'websearch']],
];
const placed = COLUMNS.flatMap(([, cards]) => cards.flat());
/** Needs an app of its own, so it isn't shown. */
const LEFT_OUT: WidgetType[] = ['transtrack'];
const missing = WIDGET_ORDER.filter((type) => !placed.includes(type) && !LEFT_OUT.includes(type));
if (missing.length > 0) console.error(`Not in the bento: ${missing.join(', ')}`);

const WIDTH = COLUMNS.reduce((sum, [width]) => sum + width + GAP, PAD * 2 - GAP);

function Card({ type }: { type: WidgetType }) {
  const card = useRootStore((state) => state.cards.find((one) => one.type === type));
  // A map is as tall as it is. The card under it takes the slack.
  const fill = type !== 'gps';
  return card ? <View style={{ flexGrow: card.collapsed || !fill ? 0 : 1, minWidth: 0 }} testID={type}><CardFrame card={card} fill={fill} /></View> : null;
}

/** The box in the page around this one, which does the sliding. */
const around = window.frameElement?.parentElement ?? null;

/** Where a phone would be, in the middle of what's in view. */
function usePhone(): { left: number; width: number } {
  const look = () => {
    const seen = around?.clientWidth ?? PHONE.width;
    const width = Math.min(PHONE.width, seen);
    return { left: (around?.scrollLeft ?? 0) + (seen - width) / 2, width };
  };
  const [at, setAt] = useState(look);
  useEffect(() => {
    const again = () => setAt(look());
    around?.addEventListener('scroll', again, { passive: true });
    window.parent.addEventListener('resize', again);
    return () => {
      around?.removeEventListener('scroll', again);
      window.parent.removeEventListener('resize', again);
    };
  }, []);
  return at;
}

export function Bento() {
  const phone = usePhone();
  useEffect(() => {
    for (const one of [document.documentElement, document.body, document.getElementById('root')!]) one.style.background = 'transparent';
    // A finger slides the box and the page. Holding a card brings up its actions, as it does on a phone.
    const style = document.createElement('style');
    style.textContent = "[style*='touch-action: none'] { touch-action: pan-x pan-y !important; } #leafdesk-overlays { border-radius: 30px; overflow: hidden; } #leafdesk-overlays:has(*) { box-shadow: 0 0 0 1px rgb(128 128 128 / 0.35), 0 30px 90px rgb(0 0 0 / 0.6); }";
    document.head.append(style);
    void useInstalledAppsStore.getState().refresh();
    startLiveSync();
    const stop = startUsageSync();
    Object.assign(window, { leaf: tour, wide: WIDTH });
    window.parent.postMessage('leaf', location.origin);
    return stop;
  }, []);
  return (
    <GestureHandlerRootView style={{ width: WIDTH, height: '100%' }}>
      <KeyboardProvider>
      <SafeAreaProvider>
        <View onLayout={({ nativeEvent }) => window.parent.postMessage({ tall: Math.ceil(nativeEvent.layout.height) }, location.origin)} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: GAP, paddingHorizontal: PAD }}>
          {COLUMNS.map(([width, cards]) => (
            <View key={String(cards[0])} style={{ width, minHeight: TALL, gap: 10, overflow: 'hidden' }}>
              {cards.map((one) =>
                Array.isArray(one) ? (
                  <View key={one[0]} style={{ flexDirection: 'row', gap: GAP, flexGrow: 1 }}>
                    {one.map((type) => <View key={type} style={{ flex: 1, minWidth: 0 }}><Card type={type} /></View>)}
                  </View>
                ) : (
                  <Card key={one} type={one} />
                ),
              )}
            </View>
          ))}
        </View>
        <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, height: PHONE.height, ...phone }}><PortalHost /></View>
      </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
