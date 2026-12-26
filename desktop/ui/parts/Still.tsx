import { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { DeskFileRef } from '@/desk/format';

import { fast, useLink } from '../link/link';
import { nameOfRef, still, whole } from '../link/stills';

const SMALL = 320;

/** Undefined while it's coming, null when the phone can't make one, or it's on Bluetooth, which is too slow for them. */
export function useStill(what: DeskFileRef | null, size: number): string | null | undefined {
  const of = what ? nameOfRef(what) : '';
  const quick = useLink(fast);
  const [shown, setShown] = useState<{ of: string; uri: string | null }>();
  useEffect(() => {
    if (!what || !quick) return;
    let here = true;
    const show = (uri: string | null) => {
      if (here) setShown({ of, uri });
    };
    still(what, size).then(show, () => show(null));
    return () => {
      here = false;
    };
    // `of` says which one it is; the object itself is new each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of, size, quick]);
  return shown?.of === of && (shown.uri || quick) ? shown.uri : quick ? undefined : null;
}

/** A picture in full. `uri` is undefined while it's coming, null when it won't; `share` of it is here. */
export function useWhole(what: DeskFileRef): { uri: string | null | undefined; share: number } {
  const of = nameOfRef(what);
  const [now, setNow] = useState<{ of: string; uri: string | null | undefined; share: number }>();
  useEffect(() => {
    let here = true;
    const show = (uri: string | null | undefined, share: number) => {
      if (here) setNow({ of, uri, share });
    };
    whole(what, () => here, (share) => show(undefined, share)).then((uri) => show(uri, 1), () => show(null, 0));
    return () => {
      here = false;
    };
    // As above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of]);
  return now?.of === of ? now : { uri: undefined, share: 0 };
}

/** A small picture of a photo, video or file, filling its box. `missing` is for when there's none. */
export function Still({ what, style, missing }: { what: DeskFileRef; style?: StyleProp<ViewStyle>; missing?: React.ReactNode }) {
  const uri = useStill(what, SMALL);
  return (
    <View style={[styles.box, style]}>
      {uri ? <Image source={{ uri }} style={styles.picture} resizeMode="cover" /> : uri === null ? missing : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  picture: { width: '100%', height: '100%' },
});
