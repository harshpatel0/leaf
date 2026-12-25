import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { openPage } from '../../pages';
import { Field } from '../../parts/Field';
import { Link } from '../../parts/Link';
import { Panel } from '../../parts/Panel';
import { Faint } from '../../parts/Words';

import { find, openApp, refresh, useApps, useThose } from './store';
import { GroupTile, Inside, Pinned, Tiles, type Group } from './Tiles';

const MOST_FOUND = 12;

/** On the first page: your pinned tiles, then your drawers, each a press away. The rest is on the page of its own. */
export function AppsPanel() {
  const { has } = useApps();
  const those = useThose();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Group | null>(null);
  useEffect(() => void refresh(), []);
  // A Leaf from before this has none to give.
  if (!has) return null;
  const { wanted, found } = find(has.apps, search);
  const none = has.pinned.length + has.drawers.length === 0;
  return (
    <Panel title="Apps" action={<Link label="All apps" onPress={() => openPage('apps')} />}>
      <Field value={search} onChange={setSearch} onEnter={() => found[0] && openApp(found[0])} placeholder="Search your apps" label="Search your apps" />
      {wanted && found.length === 0 ? <Faint>No app by that name.</Faint> : null}
      <View style={styles.tiles}>
        {wanted ? (
          <Tiles apps={found.slice(0, MOST_FOUND)} />
        ) : none ? (
          <Tiles apps={has.apps.slice(0, MOST_FOUND)} />
        ) : (
          <>
            <Pinned items={has.pinned} those={those} onFolder={setOpen} />
            {has.drawers.map((drawer) => <GroupTile key={drawer.id} of={drawer} those={those} onPress={() => setOpen(drawer)} />)}
          </>
        )}
      </View>
      <Inside of={open} those={those} onClose={() => setOpen(null)} />
    </Panel>
  );
}

const styles = StyleSheet.create({ tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 } });
