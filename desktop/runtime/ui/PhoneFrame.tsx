import { createElement, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useColors';

import { Chip } from '../../ui/parts/Chip';

import type { View as Seen } from '../bridge';
import { show, useRuntime } from './store';

/** A phone's screen, for On Leaf, in the sizes Leaf is drawn at. It's scaled to fit. */
const WIDTH = 412;
const HEIGHT = 860;

const VIEWS: [Seen, string][] = [['pinned', 'Pinned'], ['collapsed', 'Folded'], ['half', 'Half width'], ['open', 'Open'], ['full', 'Full screen'], ['glance', 'At a Glance'], ['settings', 'Settings']];

export function PhoneFrame() {
  const colors = useColors();
  const { mode, view, kind } = useRuntime((state) => state.showing);
  const info = useRuntime((state) => state.project?.cards.find((card) => card.kind === kind));
  const [room, setRoom] = useState({ width: 0, height: 0 });
  // On Leaf is a phone. One card is by itself, on the background.
  const phone = mode === 'leaf';
  const scale = phone ? Math.max(0, Math.min(1, room.width / WIDTH, room.height / HEIGHT)) : 1;
  const size = phone ? { width: WIDTH, height: HEIGHT } : room;
  // Only what the card says it can do.
  const offered = VIEWS.filter(([id]) => !info || ((id !== 'half' || info.half) && (id !== 'glance' || info.glance)));
  return (
    <View style={styles.all}>
      {mode === 'card' ? (
        <View style={styles.views}>
          {offered.map(([id, label]) => <Chip key={id} label={label} on={view === id} onPress={() => show({ view: id })} />)}
        </View>
      ) : null}
      <View style={styles.room} onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout)}>
        <View style={{ width: size.width * scale, height: size.height * scale }}>
          {createElement('iframe', {
            src: 'phone/index.html',
            title: 'Leaf',
            style: {
              ...size,
              border: 0,
              borderRadius: phone ? 40 : 28,
              transform: `scale(${scale})`,
              transformOrigin: '0 0',
              boxShadow: phone ? `0 0 0 1px ${colors.borderStrong}, 0 24px 60px rgba(0,0,0,0.5)` : `0 0 0 1px ${colors.border}`,
            },
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { flex: 1, minWidth: 0, gap: 12 },
  views: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  room: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
