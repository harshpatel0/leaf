import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type TextInput } from 'react-native';

import type { DeskApps } from '@/desk/format';

import { Shell } from '../App';
import { find, openApp, refresh, useApps, useThose } from '../features/apps/store';
import { Grid, Shelf, shelfOf, Tiles } from '../features/apps/Tiles';
import { IN_APPS } from '../features';
import { useFinding } from '../features/screen';
import { useShown } from '../features/shown';
import { Button } from '../parts/Button';
import { Fetching } from '../parts/Fetching';
import { Field } from '../parts/Field';
import { Panel } from '../parts/Panel';
import { Plate } from '../parts/Plate';
import { Faint, Problem } from '../parts/Words';

import { Elsewhere, Small } from './Small';

/** A small Leaf, from an icon of its own in the tray: your phone's apps, each opening in a window of its own. */
export function AppsApp() {
  return (
    <Shell features={IN_APPS}>
      <Small>{(here) => (here ? <Apps /> : <View style={styles.none}><Elsewhere title="Not connected">Your apps are here once your phone is back.</Elsewhere></View>)}</Small>
    </Shell>
  );
}

function Apps() {
  const { has, problem } = useApps();
  const shown = useShown(({ on }) => on);
  // Each time it comes up: an older Leaf doesn't say when you rearrange them.
  useEffect(() => {
    if (shown) void refresh();
  }, [shown]);
  if (!has) {
    return (
      <View style={styles.none}>
        <Plate style={styles.box}>
          {problem ? (
            <>
              <Problem>{problem}</Problem>
              <Button label="Try again" onPress={() => void refresh()} />
            </>
          ) : (
            <Faint>Getting your apps…</Faint>
          )}
        </Plate>
      </View>
    );
  }
  // It starts afresh each time it comes up.
  return <Drawer key={String(shown)} has={has} />;
}

function Drawer({ has }: { has: DeskApps }) {
  const those = useThose();
  const { busy, app } = useFinding();
  const [search, setSearch] = useState('');
  const field = useRef<TextInput>(null);
  useEffect(() => field.current?.focus(), []);
  const { wanted, found } = find(has.apps, search);
  const shelf = shelfOf(has.pinned, has.drawers);
  return (
    <>
      <ScrollView style={styles.fill} contentContainerStyle={styles.all} showsVerticalScrollIndicator={false}>
        {wanted ? (
          <Plate style={styles.tiles}>{found.length > 0 ? <Grid><Tiles apps={found} /></Grid> : <Faint>No app by that name.</Faint>}</Plate>
        ) : (
          <>
            {shelf.length > 0 ? <Panel title="Pinned"><Shelf items={shelf} those={those} /></Panel> : null}
            <Panel title="All apps"><Grid><Tiles apps={has.apps} /></Grid></Panel>
          </>
        )}
      </ScrollView>
      {/* At the bottom, as on the phone. */}
      <View style={styles.bottom}>
        <Fetching />
        {busy && app ? <Faint centre>{`Opening ${app.name}…`}</Faint> : null}
        <Plate style={styles.search}>
          <Field ref={field} value={search} onChange={setSearch} onEnter={() => found[0] && openApp(found[0])} placeholder="Search your apps" label="Search your apps" />
        </Plate>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  all: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 12, gap: 10 },
  none: { padding: 12 },
  box: { padding: 20, gap: 12 },
  tiles: { padding: 14 },
  bottom: { paddingHorizontal: 12, paddingBottom: 12, gap: 8 },
  search: { padding: 6 },
});
