import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { DRAWER_ICONS } from '@/consts/drawerIcons';
import type { DeskApps } from '@/desk/format';

import { Button } from '../../parts/Button';
import { Chip } from '../../parts/Chip';
import { Field } from '../../parts/Field';
import { Plate } from '../../parts/Plate';
import { Faint, Problem } from '../../parts/Words';
import { Launch } from '../screen/Launch';

import { find, openApp, refresh, useApps, useThose } from './store';
import { Grid, Inside, Pinned, Tiles, type Group } from './Tiles';

/** Your phone in a window, and all its apps: from A to Z, or only what's pinned or in one of your drawers. */
export function PhonePage() {
  const { has, problem } = useApps();
  // Leaf doesn't say when you rearrange them, so it's asked each time.
  useEffect(() => void refresh(), []);
  return (
    <ScrollView contentContainerStyle={styles.all}>
      <Launch />
      {has ? (
        <Apps has={has} />
      ) : (
        <Plate style={styles.none}>
          {problem ? (
            <>
              <Problem>{problem}</Problem>
              <Button label="Try again" onPress={() => void refresh()} />
            </>
          ) : (
            <Faint>Getting your apps…</Faint>
          )}
        </Plate>
      )}
    </ScrollView>
  );
}

const PINNED = 'pinned';

function Apps({ has }: { has: DeskApps }) {
  const those = useThose();
  const [search, setSearch] = useState('');
  /** Pinned, or a drawer's id; null for all of them. */
  const [only, setOnly] = useState<string | null>(null);
  const [open, setOpen] = useState<Group | null>(null);
  const { wanted, found } = find(has.apps, search);
  const drawer = has.drawers.find(({ id }) => `drawer ${id}` === only);
  const nothing = wanted !== '' && found.length === 0;
  const pinned = only === PINNED && has.pinned.length > 0;

  let shown: ReactNode = <Tiles apps={has.apps} />;
  if (wanted) shown = <Tiles apps={found} />;
  else if (pinned) shown = <Pinned items={has.pinned} those={those} onFolder={setOpen} />;
  else if (drawer) shown = <Tiles apps={those(drawer.apps)} />;

  const pick = (which: string | null) => () => {
    setSearch('');
    setOnly(which);
  };
  return (
    <>
      <View style={styles.pick}>
        <Field value={search} onChange={setSearch} onEnter={() => found[0] && openApp(found[0])} placeholder="Search your apps" label="Search your apps" width={240} />
        {/* A search is through all of them. */}
        <Chip label="All apps" on={!!wanted || (!pinned && !drawer)} onPress={pick(null)} />
        {has.pinned.length > 0 ? <Chip label="Pinned" on={!wanted && pinned} onPress={pick(PINNED)} /> : null}
        {has.drawers.map(({ id, name, icon }) => (
          <Chip key={id} label={name} Icon={(DRAWER_ICONS as Record<string, LucideIcon | undefined>)[icon]} on={!wanted && drawer?.id === id} onPress={pick(`drawer ${id}`)} />
        ))}
      </View>
      <Plate style={styles.tiles}>{nothing ? <Faint>No app by that name.</Faint> : <Grid>{shown}</Grid>}</Plate>
      <Inside of={open} those={those} onClose={() => setOpen(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  all: { width: '100%', maxWidth: 1060, alignSelf: 'center', gap: 14, paddingBottom: 12 },
  none: { padding: 24, gap: 14, alignItems: 'center' },
  pick: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  tiles: { padding: 14 },
});
