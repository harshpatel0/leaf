import { Play } from 'lucide-react-native';
import { Pressable, StyleSheet, View, type DimensionValue } from 'react-native';

import type { DeskPhoto } from '@/desk/format';

import { useInset } from '../../parts/Plate';
import { mouse, type Mouse } from '../../parts/mouse';
import { Still } from '../../parts/Still';
import { Faint } from '../../parts/Words';
import { dragging, type Load } from '../transfers/drag';

import { when } from './show';

export function Thumb({ photo, size, onto, onOpen, onMenu }: { photo: DeskPhoto; size: DimensionValue; /** Where in LeafDesk it can be dragged to. Anywhere outside it's always. */ onto?: Load['onto']; onOpen: () => void; onMenu?: (event: Mouse) => void }) {
  const inset = useInset();
  const drag = dragging(() => ({ label: photo.name || (photo.video ? 'Video' : 'Photo'), files: [{ photo: photo.id }], still: { photo: photo.id }, onto }));
  return (
    <View {...mouse({ onPointerDown: drag, onContextMenu: onMenu })} style={{ width: size }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${photo.video ? 'Video' : 'Photo'}, ${when(photo.time)}`}
        onPress={onOpen}
        style={[styles.thumb, { backgroundColor: inset }]}
      >
        <Still what={{ photo: photo.id }} style={styles.fill} missing={<Faint>{photo.name}</Faint>} />
        {photo.video ? (
          <View style={styles.play}>
            <Play size={13} color="#fff" fill="#fff" />
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { aspectRatio: 1, borderRadius: 12, overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  play: { position: 'absolute', right: 6, bottom: 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0009' },
});
