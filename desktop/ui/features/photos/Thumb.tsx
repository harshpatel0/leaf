import { Play } from 'lucide-react-native';
import { Pressable, StyleSheet, View, type DimensionValue } from 'react-native';

import type { DeskPhoto } from '@/desk/format';
import { useColors } from '@/hooks/useColors';

import { mouse, type Mouse } from '../../parts/mouse';
import { Still } from '../../parts/Still';
import { Faint } from '../../parts/Words';

import { when } from './show';

export function Thumb({ photo, size, onOpen, onMenu }: { photo: DeskPhoto; size: DimensionValue; onOpen: () => void; onMenu?: (event: Mouse) => void }) {
  const colors = useColors();
  return (
    <View {...(onMenu ? mouse({ onContextMenu: onMenu }) : null)} style={{ width: size }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${photo.video ? 'Video' : 'Photo'}, ${when(photo.time)}`}
        onPress={onOpen}
        style={[styles.thumb, { backgroundColor: colors.surfaceElevated }]}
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
