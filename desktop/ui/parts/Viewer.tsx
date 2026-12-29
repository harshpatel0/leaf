import { ChevronLeft, ChevronRight, Trash2, X, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, unstable_createElement as element, View } from 'react-native-web';

import type { DeskFileRef } from '@/desk/format';
import { useFontFamily } from '@/hooks/useFontFamily';

import { take } from '../features/transfers/take';
import { host } from '../link/host';
import { useLink } from '../link/link';
import { nameOfRef } from '../link/stills';

import type { FileKind } from './kinds';
import { isCopy, useKeys } from './mouse';
import { Moving } from './Moving';
import { useStill, useWhole } from './Still';

export interface Viewed {
  what: DeskFileRef;
  name: string;
  kind: FileKind;
  /** When it's from, how big it is. */
  detail: string;
}

interface Props {
  item: Viewed;
  onPrevious?: () => void;
  onNext?: () => void;
  /** What can be done with it. */
  actions: { label: string; Icon: LucideIcon; onPress: () => void }[];
  /** Deletes it, once you've said so. */
  onRemove?: () => void;
  onClose: () => void;
}

/** Dragging it moves the window (Tauri looks for this by name), apart from the buttons on it. */
const drag = { dataSet: { tauriDragRegion: 'deep' } } as object;

const SMALL = 320;
const LARGE = 1920;

/** A photo, video or sound over the whole window. Arrow keys go to the next one, Ctrl+C copies it, Delete deletes it, Escape closes it. */
export function Viewer({ item, onPrevious, onNext, actions, onRemove, onClose }: Props) {
  const fonts = useFontFamily();
  const plays = item.kind === 'video' || item.kind === 'sound';
  useKeys((event) => {
    const { key } = event;
    if (isCopy(event)) {
      void take([item.what], 'copy');
      return true;
    }
    const go = { Escape: onClose, ArrowLeft: onPrevious, ArrowRight: onNext, Delete: onRemove }[key];
    // The player has its own use for the arrows.
    if (!go || (plays && key !== 'Escape' && document.activeElement?.tagName === 'VIDEO')) return false;
    go();
    return true;
  });
  return (
    <Moving style={StyleSheet.absoluteFill}>
      <View style={styles.over} aria-modal>
        <View {...drag} style={[styles.top, !host.frame && styles.mac]}>
          <View style={styles.fill}>
            <Text numberOfLines={1} style={[styles.name, { fontFamily: fonts.semibold }]}>{item.name}</Text>
            <Text numberOfLines={1} style={[styles.detail, { fontFamily: fonts.regular }]}>{item.detail}</Text>
          </View>
          {actions.map((action) => <Round key={action.label} {...action} />)}
          {onRemove ? <Round Icon={Trash2} label="Delete" onPress={onRemove} /> : null}
          <Round Icon={X} label="Close" onPress={onClose} />
        </View>
        <View style={styles.middle}>
          <View style={styles.side}>{onPrevious ? <Round Icon={ChevronLeft} label="Previous" onPress={onPrevious} /> : null}</View>
          <View style={styles.stage}>{plays ? <Player key={nameOfRef(item.what)} item={item} /> : <Moving key={nameOfRef(item.what)} way="pop" style={styles.whole}><Picture item={item} /></Moving>}</View>
          <View style={styles.side}>{onNext ? <Round Icon={ChevronRight} label="Next" onPress={onNext} /> : null}</View>
        </View>
      </View>
    </Moving>
  );
}

function Picture({ item }: { item: Viewed }) {
  const fonts = useFontFamily();
  const small = useStill(item.what, SMALL);
  const large = useStill(item.what, LARGE);
  const { uri: full, share } = useWhole(item.what);
  const uri = full ?? large ?? small;
  if (uri) {
    return (
      <>
        <Image source={{ uri }} style={styles.picture} resizeMode="contain" accessibilityLabel={item.name} />
        {full ? null : (
          <View style={styles.coming} role="status">
            {full === undefined ? <ActivityIndicator size="small" color="#fff" /> : null}
            <Text style={[styles.comingText, { fontFamily: fonts.medium }]}>{full === undefined ? `Loading full picture${share > 0 ? ` ${Math.round(share * 100)}%` : ''}` : 'Couldn’t load the full picture'}</Text>
          </View>
        )}
      </>
    );
  }
  return <Text style={[styles.say, { fontFamily: fonts.regular }]}>{large === null && full === null ? 'Your phone can’t show this one, but you can still copy it.' : 'Loading…'}</Text>;
}

/** Plays it while it's still on the phone (src-tauri/src/scheme.rs), a part at a time. */
function Player({ item }: { item: Viewed }) {
  const fonts = useFontFamily();
  const phone = useLink((state) => state.phone);
  const poster = useStill(item.kind === 'video' ? item.what : null, SMALL);
  const [failed, setFailed] = useState(false);
  if (!phone) return null;
  if (failed) {
    return (
      <Text style={[styles.say, { fontFamily: fonts.regular }]}>
        This can’t be played from here. Some phones record in a format (HEVC) that this computer needs extra software for. Copy it to this computer to open it in another player.
      </Text>
    );
  }
  return element('video', {
    src: host.address('video', { phone, ...item.what }),
    poster: poster ?? undefined,
    controls: true,
    autoPlay: true,
    playsInline: true,
    'aria-label': item.name,
    onError: () => setFailed(true),
    style: item.kind === 'video' ? styles.video : styles.sound,
  });
}

function Round({ Icon, label, onPress }: { Icon: typeof X; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.round}>
      <Icon size={20} color="#fff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Dark whatever the theme, as galleries are.
  over: { ...StyleSheet.absoluteFill, backgroundColor: '#0c0c0cf2' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, paddingBottom: 8 },
  /** Clear of the Mac's close, minimise and zoom buttons. */
  mac: { paddingLeft: 92 },
  fill: { flex: 1, minWidth: 0 },
  name: { color: '#fff', fontSize: 16 },
  detail: { color: '#ffffffb0', fontSize: 13 },
  middle: { flex: 1, minHeight: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 20 },
  side: { width: 44 },
  stage: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', minWidth: 0, minHeight: 0 },
  whole: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  picture: { width: '100%', height: '100%' },
  coming: { position: 'absolute', right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 10, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#1c1c1ce6' },
  comingText: { color: '#fff', fontSize: 13 },
  video: { width: '100%', height: '100%', objectFit: 'contain' } as object,
  sound: { width: '100%', maxWidth: 520, height: 56 },
  say: { color: '#ffffffd0', fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 420 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff1f' },
});
