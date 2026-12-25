import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { openPage } from '../../pages';
import { Link } from '../../parts/Link';
import { Panel } from '../../parts/Panel';
import { Portal } from '../../../shims/Portal';
import { Viewer } from '../../parts/Viewer';
import { Faint } from '../../parts/Words';
import { useReady } from '../ready';
import { waysToTake } from '../transfers/take';

import { viewed } from './show';
import { Thumb } from './Thumb';

import { loadRecent, useRecentPhotos } from './store';

/** The newest photos, on the first page. */
export function RecentPhotos() {
  const { list } = useRecentPhotos();
  const { ready } = useReady();
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    void loadRecent();
    // For what you've taken since.
    window.addEventListener('focus', loadRecent);
    return () => window.removeEventListener('focus', loadRecent);
  }, [ready]);

  const at = list.findIndex((p) => p.id === open);
  return (
    <Panel title="Photos" action={<Link label="See all" onPress={() => openPage('photos')} />}>
      {!ready ? <Faint>Your phone asks you first. Open Photos to start, or choose “Always allow” on your phone to have them here.</Faint> : null}
      {list.length > 0 ? <View style={styles.grid}>{list.map((p) => <Thumb key={p.id} photo={p} size="32%" onOpen={() => setOpen(p.id)} />)}</View> : null}
      {at >= 0 ? (
        <Portal>
          <Viewer
            item={viewed(list[at])}
            onPrevious={at > 0 ? () => setOpen(list[at - 1].id) : undefined}
            onNext={at < list.length - 1 ? () => setOpen(list[at + 1].id) : undefined}
            actions={waysToTake([{ photo: list[at].id }])}
            onClose={() => setOpen(null)}
          />
        </Portal>
      ) : null}
    </Panel>
  );
}

const styles = StyleSheet.create({ grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: '2%', rowGap: 6 } as object });
