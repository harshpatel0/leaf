import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { FEATURES } from './features';
import { LeaveKeychain } from './KeyStorage';
import type { Place } from './link/feature';
import { isShut, useGuard } from './link/guard';
import type { Area } from './link/host';
import { begin, connected, fast, useLink } from './link/link';
import { usePages } from './pages';
import { AddressRow, Pairing } from './Pairing';
import { Button } from './parts/Button';
import { Locked } from './parts/Locked';
import { NeedsWifi } from './parts/NeedsWifi';
import { Plate } from './parts/Plate';
import { NARROW, WIDE } from './parts/widths';
import { Faint, Problem, Title } from './parts/Words';
import { TitleBar } from './TitleBar';

/** Everything in the window: pairing, or the phone that's shown. */
export function Main() {
  const link = useLink();
  const guard = useGuard();
  const { open } = usePages();
  /** How many phones there were when "Pair another" was chosen: one more, and it's done. */
  const [pairing, setPairing] = useState<number | null>(null);
  const phone = link.phones.find((p) => p.id === link.phone);
  const adding = !phone || pairing === link.phones.length;
  const here = connected(link);
  const current = here ? FEATURES.find((f) => f.name === open && f.page && link.may.includes(f.page.permission))?.page : undefined;

  const { begun } = link;
  const shut = begun?.state === 'locked' || isShut('app', guard);
  const running = begun?.state === 'ready' && !shut;

  const body = () => {
    if (shut) return <Middle><Locked area="app" title="LeafDesk" onOpen={() => void begin()} /></Middle>;
    if (begun?.state === 'broken') return <Middle><Problem>{begun.why}</Problem></Middle>;
    if (begun?.state === 'noKeys') return <Middle><NoKeys why={begun.why} /></Middle>;
    if (!begun) return <Middle><Faint>Starting… If your system asks to unlock its keychain, allow it: LeafDesk’s key is kept there.</Faint></Middle>;
    if (adding) return <Middle><Pairing onCancel={phone ? () => setPairing(null) : null} /></Middle>;
    if (current) return <View style={styles.page}>{current.wifi && !fast(link) ? <NeedsWifi what={current.label} /> : current.lock && isShut(current.lock, guard) ? <Middle><Locked area={current.lock} title={current.label} /></Middle> : <current.Page />}</View>;
    return <Home here={here} keptAt={link.keptAt} />;
  };
  return (
    <>
      <TitleBar running={running} pairing={adding} onPair={() => setPairing(link.phones.length)} />
      <View style={styles.fill}>{body()}</View>
      {running && here && !adding ? FEATURES.map(({ name, Over }) => (Over ? <Over key={name} /> : null)) : null}
    </>
  );
}

/** The system's keychain can't be used, and LeafDesk's keys belong there. */
function NoKeys({ why }: { why: string }) {
  return (
    <View style={styles.stack}>
      <Title>LeafDesk can’t get to its keys</Title>
      <Faint>{`They’re kept in your system’s keychain, which couldn’t be opened. Unlock it, then try again. (${why})`}</Faint>
      <Button main label="Try again" onPress={() => void begin()} />
      <LeaveKeychain fresh onDone={() => void begin()} />
    </View>
  );
}

/** One thing by itself in the window. */
function Middle({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView contentContainerStyle={styles.middle}>
      <Plate radius={30} style={styles.box}>{children}</Plate>
    </ScrollView>
  );
}

/** Notifications, cards, and photos and files: side by side when there's room. */
function Home({ here, keptAt }: { here: boolean; keptAt: number | null }) {
  const { width } = useWindowDimensions();
  const may = useLink((link) => link.may);
  const quick = useLink(fast);
  const guard = useGuard();
  const panels = (...places: Place[]) =>
    FEATURES.flatMap(({ name, home, page }) =>
      home && places.includes(home.place) && (home.place === 'middle' || here) && (!home.wifi || quick) && (!home.permission || may.includes(home.permission)) ? [home.lock && isShut(home.lock, guard) ? <LockedPanel key={name} area={home.lock} title={page?.label ?? name} /> : <home.Panel key={name} />] : [],
    );
  const away = here ? null : <Away keptAt={keptAt} />;
  if (width < NARROW) {
    // Photos and files are a press away.
    return <Column style={styles.fill}>{away}{panels('left', 'middle')}</Column>;
  }
  const left = panels('left');
  const right = panels('right');
  const side = [...left, ...(width < WIDE ? right : [])];
  return (
    <View style={styles.columns}>
      {side.length > 0 ? <Column style={styles.side}>{side}</Column> : null}
      <Column style={styles.cards}>{away}{panels('middle')}</Column>
      {width >= WIDE && right.length > 0 ? <Column style={styles.side}>{right}</Column> : null}
    </View>
  );
}

function LockedPanel({ area, title }: { area: Area; title: string }) {
  return <Plate style={styles.away}><Locked area={area} title={title} /></Plate>;
}

function Column({ style, children }: { style: object; children: React.ReactNode }) {
  return <ScrollView style={style} contentContainerStyle={styles.column} showsVerticalScrollIndicator={false}>{children}</ScrollView>;
}

function Away({ keptAt }: { keptAt: number | null }) {
  const from = keptAt ? new Date(keptAt).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : null;
  return (
    <Plate style={styles.away}>
      <Title>Not connected</Title>
      <Faint>{`Turn on LeafDesk in Leaf’s settings, and type the address it shows if this doesn’t connect by itself.${from ? ` These cards are from ${from}.` : ''}`}</Faint>
      <AddressRow />
    </Plate>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 14, alignItems: 'flex-start' },
  fill: { flex: 1, minHeight: 0 },
  page: { flex: 1, minHeight: 0, paddingHorizontal: 12, paddingBottom: 12 },
  middle: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 520, padding: 24 },
  columns: { flex: 1, minHeight: 0, flexDirection: 'row', justifyContent: 'center' },
  side: { flex: 1, maxWidth: 380 },
  cards: { flex: 1.5, maxWidth: 620 },
  column: { paddingHorizontal: 8, paddingTop: 4, paddingBottom: 24, gap: 12 },
  away: { padding: 20, gap: 12 },
});
