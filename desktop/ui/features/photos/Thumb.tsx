import { Play } from 'lucide-react-native';
import { Pressable, StyleSheet, View, type DimensionValue } from 'react-native';

import type { DeskPhoto } from '@/desk/format';

import { useInset } from '../../parts/Plate';
import { isCopy, mouse, useKeys, type Mouse } from '../../parts/mouse';
import { Still } from '../../parts/Still';
import { Faint } from '../../parts/Words';
import { dragging, type Load } from '../transfers/drag';
import { take } from '../transfers/take';

import { when } from './show';

/** Ctrl+C copies the photo under the mouse, or else the one you've tabbed to, and Delete deletes it. `on`: not while one is open over them all. */
export function useThumbKeys(on: boolean, onRemove?: (photo: string) => void): void {
  useKeys((event) => {
    const remove = event.key === 'Delete' && onRemove;
    if (!remove && !isCopy(event)) return false;
    const thumb = document.querySelector<HTMLElement>('[data-photo]:hover') ?? document.activeElement?.closest<HTMLElement>('[data-photo]');
    const photo = thumb?.dataset.photo;
    if (!photo) return false;
    if (remove) remove(photo);
    else void take([{ photo }], 'copy');
    return true;
  }, on);
}

export function Thumb({ photo, size, onto, onOpen, onMenu }: { photo: DeskPhoto; size: DimensionValue; /** Where in LeafDesk it can be dragged to. Anywhere outside it's always. */ onto?: Load['onto']; onOpen: () => void; onMenu?: (event: Mouse) => void }) {
  const inset = useInset();
  const drag = dragging(() => ({ label: photo.name || (photo.video ? 'Video' : 'Photo'), files: [{ photo: photo.id }], still: { photo: photo.id }, onto }));
  return (
    <View {...mouse({ onPointerDown: drag, onContextMenu: onMenu })} {...({ dataSet: { photo: photo.id } } as object)} style={{ width: size }}>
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
