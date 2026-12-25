import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { DRAWER_ICONS } from '@/consts/drawerIcons';
import { useColors } from '@/hooks/useColors';

import { Button } from '../../parts/Button';
import { Field } from '../../parts/Field';
import { Plate } from '../../parts/Plate';
import { Faint, Problem, Title } from '../../parts/Words';

import { find, openApp, refresh, useApps, useThose } from './store';
import { Inside, Pinned, Tiles, type Group as Some } from './Tiles';

/** Your pinned tiles, your drawers, then everything from A to Z, as on Tiles and the Drawer page. */
export function Apps() {
  const { has, problem } = useApps();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Some | null>(null);
  // Leaf doesn't say when you rearrange them, so it's asked each time.
  useEffect(() => void refresh(), []);
  const those = useThose();
  if (!has) return <Plate style={styles.one}>{problem ? <><Problem>{problem}</Problem><Button label="Try again" onPress={() => void refresh()} /></> : <Faint>Getting your apps…</Faint>}</Plate>;

  const { wanted, found } = find(has.apps, search);
  return (
    <>
      <View style={styles.search}>
        <Field value={search} onChange={setSearch} onEnter={() => found[0] && openApp(found[0])} placeholder="Search your apps" label="Search your apps" width={280} />
      </View>
      <ScrollView contentContainerStyle={styles.all}>
        {wanted ? (
          <Group title={found.length > 0 ? 'Found' : 'No app by that name'}><Tiles apps={found} /></Group>
        ) : (
          <>
            {has.pinned.length > 0 ? (
              <Group title="Pinned">
                <Pinned items={has.pinned} those={those} onFolder={setOpen} />
              </Group>
            ) : null}
            {has.drawers.map((drawer) => (
              <Group key={drawer.id} title={drawer.name} Icon={(DRAWER_ICONS as Record<string, LucideIcon | undefined>)[drawer.icon]}>
                <Tiles apps={those(drawer.apps)} />
              </Group>
            ))}
            <Group title="All apps"><Tiles apps={has.apps} /></Group>
          </>
        )}
      </ScrollView>
      <Inside of={open} those={those} onClose={() => setOpen(null)} />
    </>
  );
}

function Group({ title, Icon, children }: { title: string; Icon?: LucideIcon; children: ReactNode }) {
  const colors = useColors();
  return (
    <Plate style={styles.group}>
      <View style={styles.title}>
        {Icon ? <Icon size={18} color={colors.accentText} /> : null}
        <Title>{title}</Title>
      </View>
      <View style={styles.tiles}>{children}</View>
    </Plate>
  );
}

const styles = StyleSheet.create({
  one: { alignSelf: 'center', marginTop: 40, padding: 24, gap: 14, alignItems: 'center' },
  search: { alignItems: 'center', paddingBottom: 12 },
  all: { width: '100%', maxWidth: 1060, alignSelf: 'center', gap: 12, paddingBottom: 12 },
  group: { padding: 14, gap: 8 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
});
