import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import type { WindowFeature } from '../link/feature';
import { isShut, useGuard } from '../link/guard';
import { host } from '../link/host';
import { connected, forgetNotice, useLink, type Notice } from '../link/link';
import { useTour } from '../tour/store';

import { Fetching } from './Fetching';
import { Glide } from './Moving';
import { Toast } from './Toast';

const SAID_MS = 6000;

/** Everything that's said in passing, in the bottom right corner, one above the other. A feature adds its own as `Toast`. */
export function Toasts({ features }: { features: WindowFeature[] }) {
  const notices = useLink((link) => link.notices);
  const here = useLink((link) => link.begun?.state === 'ready' && connected(link));
  const shut = useGuard((guard) => isShut('app', guard));
  const touring = useTour((tour) => tour.open);
  return (
    <View style={[styles.at, host.window === 'apps' && styles.overSearch]}>
      <Glide style={styles.all}>
        {here && !shut && !touring ? features.map(({ name, Toast: Its }) => (Its ? <Its key={name} /> : null)) : null}
        <Fetching />
        {notices.map((notice) => <Said key={notice.id} {...notice} />)}
      </Glide>
    </View>
  );
}

function Said({ id, text }: Notice) {
  useEffect(() => {
    const gone = setTimeout(() => forgetNotice(id), SAID_MS);
    return () => clearTimeout(gone);
  }, [id]);
  return <Toast>{text}</Toast>;
}

const styles = StyleSheet.create({
  // What's between them, and beside them, can still be pressed.
  at: { position: 'absolute', right: 16, bottom: 16, width: 320, maxWidth: '90%', pointerEvents: 'box-none' },
  /** The window with your phone's apps has its search there. */
  overSearch: { right: 12, bottom: 78 },
  all: { alignItems: 'flex-end', gap: 8, pointerEvents: 'box-none' },
});
