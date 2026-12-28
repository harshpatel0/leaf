/** One card by itself, however Leaf can show it: its own widgets, over the wallpaper. */
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, useAnimatedStyle, withTiming, ZoomIn, ZoomOut } from 'react-native-reanimated';

import { GlanceStrip } from '@/components/pinned/GlanceStrip';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useGlanceItems } from '@/glance/useGlanceItems';
import { CardFrame, CardSettingsPane } from '@/root/CardFrame';
import { PinnedRootCard } from '@/root/PinnedCardStrip';
import { Surface } from '@/ui/Surface';

import type { View as View_ } from '../bridge';

import { idOf, useStage } from './control';
import { host } from './host';

/** How long one way of seeing a card takes to become the next. */
const SWAP_MS = 260;

export function Stage() {
  const { view, kind } = useStage();
  const card = useRootStore((state) => state.cards.find((one) => kind && one.id === idOf(kind)));
  if (!card) return <Words>Open a server, a card pack or some XML, and your card shows here.</Words>;
  // Folded, half width and open are one card, so Leaf's own folding plays between them. The rest fade across.
  const group = view === 'collapsed' || view === 'half' || view === 'open' ? 'card' : view;
  return (
    <View style={styles.fill}>
      <Animated.View
        key={`${card.id} ${group}`}
        entering={(group === 'full' ? ZoomIn : FadeInDown).duration(SWAP_MS)}
        exiting={(group === 'full' ? ZoomOut : FadeOut).duration(SWAP_MS)}
        style={StyleSheet.absoluteFill}
      >
        <Seen card={card} view={view} />
      </Animated.View>
    </View>
  );
}

/** `view` stays what it was on the one that's on its way out. */
function Seen({ card, view }: { card: RootCard; view: View_ }) {
  const [shown] = useState(view);
  // Only the folding card changes what it shows while it's there.
  const now = shown === 'collapsed' || shown === 'half' || shown === 'open' ? (view === 'collapsed' || view === 'half' || view === 'open' ? view : shown) : shown;
  if (now === 'full') {
    return (
      <View style={[styles.fill, styles.column]}>
        <CardFrame
          card={card}
          alone={() => {
            useStage.setState({ view: 'open' });
            host().shown('open');
          }}
        />
      </View>
    );
  }
  if (now === 'glance') return <Glance />;
  return (
    <ScrollView style={styles.fill} contentContainerStyle={[styles.page, styles.column]}>
      {now === 'pinned' ? (
        <PinnedRootCard cardId={card.id} />
      ) : now === 'settings' ? (
        <Surface material="card" radius={28} style={styles.settings}>
          <CardSettingsPane card={card} />
        </Surface>
      ) : (
        <Width half={now === 'half'}>
          <CardFrame card={card} />
        </Width>
      )}
    </ScrollView>
  );
}

function Width({ half, children }: { half: boolean; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ width: withTiming(half ? '50%' : '100%', { duration: SWAP_MS }) }), [half]);
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** At a Glance, with nothing in it but what your card says. */
function Glance() {
  const items = useGlanceItems(true);
  return (
    <View style={styles.glance}>
      {items.length === 0 ? <Words>Nothing to glance at just now, so At a Glance isn’t there.</Words> : <GlanceStrip />}
    </View>
  );
}

function Words({ children }: { children: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={[styles.fill, styles.middle]}>
      <Surface material="card" radius={24} style={styles.words}>
        <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 15, textAlign: 'center' }}>{children}</Text>
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { flexGrow: 1, justifyContent: 'center', padding: 12 },
  // As wide as it is on a phone, however wide the window.
  column: { width: '100%', maxWidth: 412, alignSelf: 'center' },
  settings: { paddingHorizontal: 20, paddingVertical: 18 },
  glance: { flex: 1, width: '100%', maxWidth: 412, alignSelf: 'center', justifyContent: 'center' },
  middle: { alignItems: 'center', justifyContent: 'center', padding: 36 },
  words: { padding: 22 },
});
