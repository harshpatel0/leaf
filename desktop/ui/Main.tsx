import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { DemoBackdrop } from '@/showcase/look';

import { FEATURES } from './features';
import { NearbyStatus } from './features/nearby/NearbyStatus';
import { LeaveKeychain } from './KeyStorage';
import { isShut, useGuard } from './link/guard';
import { begin, connected, fast, useLink } from './link/link';
import { usePrefs } from './link/prefs';
import { usePages } from './pages';
import { AddressRow, Pairing } from './Pairing';
import { Column, usePanels } from './Panels';
import { Button } from './parts/Button';
import { Locked } from './parts/Locked';
import { Slide } from './parts/Moving';
import { KeepFast, NeedsWifi } from './parts/NeedsWifi';
import { Plate } from './parts/Plate';
import { NARROW, WIDE } from './parts/widths';
import { Faint, Problem, Title } from './parts/Words';
import { TitleBar } from './TitleBar';
import { endTour, useTour } from './tour/store';
import { Tour } from './tour/Tour';

/** Everything in the window: pairing, or the phone that's shown. */
export function Main() {
  const link = useLink();
  const guard = useGuard();
  const { open } = usePages();
  /** How many phones there were when "Pair another" was chosen: one more, and it's done. */
  const [pairing, setPairing] = useState<number | null>(null);
  const phone = link.phones.find((p) => p.id === link.phone);
  const toured = usePrefs((state) => state.toured);
  const again = useTour((state) => state.open);
  const adding = !phone || pairing === link.phones.length;
  const here = connected(link);
  const place = here ? FEATURES.findIndex((f) => f.name === open && f.page && (!f.page.permission || link.may.includes(f.page.permission))) : -1;
  const current = FEATURES[place]?.page;

  const { begun } = link;
  const shut = begun?.state === 'locked' || isShut('app', guard);
  const running = begun?.state === 'ready' && !shut;

  const touring = running && (again || (!phone && !toured));

  const body = () => {
    if (shut) return <Middle><Locked area="app" title="LeafDesk" onOpen={() => void begin()} /></Middle>;
    if (begun?.state === 'broken') return <Middle><Problem>{begun.why}</Problem></Middle>;
    if (begun?.state === 'noKeys') return <Middle><NoKeys why={begun.why} /></Middle>;
    if (!begun) return <Middle><Faint>Starting… If your system asks to unlock its keychain, allow it: LeafDesk’s key is kept there.</Faint></Middle>;
    if (touring) return <Tour hello={!again} doneLabel={phone ? 'Done' : 'Pair your phone'} onDone={endTour} />;
    if (adding) return <Middle><Pairing onCancel={phone ? () => setPairing(null) : null} /></Middle>;
    if (current) return <View style={styles.page}>{current.lock && isShut(current.lock, guard) ? <Middle><Locked area={current.lock} title={current.label} /></Middle> : <>{current.wifi ? <KeepFast /> : null}{current.wifi && !fast(link) ? <NeedsWifi what={current.label} /> : <current.Page />}</>}</View>;
    return <Home here={here} keptAt={link.keptAt} />;
  };
  /** The pages are in a row, with the first one at its start (-1). */
  const paged = running && !adding && !touring;
  return (
    <>
      {touring ? <View style={styles.behind}><View style={styles.larger}><DemoBackdrop /></View></View> : null}
      <TitleBar running={running} pairing={adding || touring} onPair={() => setPairing(link.phones.length)} />
      <Slide id={paged ? (current ? `page ${open}` : 'home') : touring ? 'tour' : `${begun?.state} ${shut}`} at={paged ? place : null}>{body()}</Slide>
      {running && here && !adding && !touring ? FEATURES.map(({ name, Over }) => (Over ? <Over key={name} /> : null)) : null}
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
  const panels = usePanels(FEATURES);
  const away = <><Newcomer />{here ? null : <Away keptAt={keptAt} />}</>;
  if (width < NARROW) {
    // Photos and files are a press away.
    return <Column style={styles.fill}>{away}{panels('top', 'left', 'middle')}</Column>;
  }
  const left = panels('left');
  const right = panels('right');
  const side = [...left, ...(width < WIDE ? right : [])];
  return (
    <>
      <View style={styles.above}>{panels('top')}</View>
      <View style={styles.columns}>
        {side.length > 0 ? <Column style={styles.side}>{side}</Column> : null}
        <Column style={styles.cards}>{away}{panels('middle')}</Column>
        {width >= WIDE && right.length > 0 ? <Column style={styles.side}>{right}</Column> : null}
      </View>
    </>
  );
}

/** Paired before LeafDesk had a tour: it's recommended until you've seen it or said no. */
function Newcomer() {
  const toured = usePrefs((state) => state.toured);
  if (toured) return null;
  return (
    <Plate style={styles.away}>
      <Title>See what’s new in LeafDesk</Title>
      <Faint>There’s a lot more it can do since you paired your phone. The tour takes a minute, and it’s in LeafDesk settings if you’d like it later.</Faint>
      <View style={styles.row}>
        <Button main label="Show me around" onPress={() => useTour.setState({ open: true })} />
        <Button label="Not now" onPress={endTour} />
      </View>
    </Plate>
  );
}

function Away({ keptAt }: { keptAt: number | null }) {
  const from = keptAt ? new Date(keptAt).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : null;
  return (
    <Plate style={styles.away}>
      <Title>Not connected</Title>
      <Faint>{`This connects by itself when your phone is plugged in or nearby with Bluetooth on. If it doesn’t, open Leaf’s settings, LeafDesk, and tap Connect over WiFi now. Still nothing? Type the address it shows.${from ? ` These cards are from ${from}.` : ''}`}</Faint>
      <NearbyStatus />
      <AddressRow />
    </Plate>
  );
}

const styles = StyleSheet.create({
  behind: { ...StyleSheet.absoluteFill, overflow: 'hidden', pointerEvents: 'none' },
  // A blur fades out at its edges, so they're kept out of sight.
  larger: { ...StyleSheet.absoluteFill, transform: [{ scale: 1.15 }] },
  stack: { gap: 14, alignItems: 'flex-start' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fill: { flex: 1, minHeight: 0 },
  page: { flex: 1, minHeight: 0, paddingHorizontal: 12, paddingBottom: 12 },
  middle: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 520, padding: 24 },
  above: { width: '100%', maxWidth: 1496, alignSelf: 'center', paddingHorizontal: 16, paddingBottom: 8 },
  columns: { flex: 1, minHeight: 0, flexDirection: 'row', justifyContent: 'center', paddingHorizontal: 8 },
  side: { flex: 1, maxWidth: 410 },
  cards: { flex: 1.5, maxWidth: 660 },
  away: { padding: 20, gap: 12 },
});
