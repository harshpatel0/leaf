import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { FEATURES } from './features';
import { host, type Phone } from './link/host';
import { connected, show, useLink } from './link/link';
import { AddressRow, Pairing } from './Pairing';
import { Button } from './parts/Button';
import { Faint, Problem, Title } from './parts/Words';

/** Everything in the window: pairing, or the phone that's shown. */
export function Main() {
  const link = useLink();
  /** How many phones there were when "Pair another" was chosen: one more, and it's done. */
  const [pairing, setPairing] = useState<number | null>(null);
  /** The feature whose page is open; null for the first page. */
  const [open, setOpen] = useState<string | null>(null);
  const phone = link.phones.find((p) => p.id === link.phone);

  if (link.broken) return <Problem>{link.broken}</Problem>;
  if (!link.started) return <Faint>Starting… If your system asks to unlock its keychain, allow it: LeafDesk’s key is kept there.</Faint>;
  if (!phone || pairing === link.phones.length) return <Pairing onCancel={phone ? () => setPairing(null) : null} />;

  const here = connected(link);
  const pages = FEATURES.flatMap(({ name, page }) => (page && here && link.may.includes(page.permission) ? [{ name, ...page }] : []));
  const current = pages.find((p) => p.name === open);
  return (
    <>
      <Header phone={phone} here={here} keptAt={link.keptAt} mayEdit={link.may.includes('edit')} onPairAnother={() => setPairing(link.phones.length)} />
      {here ? null : <AddressRow />}
      {link.phones.length > 1 ? (
        <View style={styles.row}>
          {link.phones.map((p) => <Button key={p.id} label={p.name} main={p.id === phone.id} onPress={() => void show(p.id)} />)}
        </View>
      ) : null}
      {pages.length > 0 ? (
        <View style={styles.row}>
          <Button label="Cards" main={!current} onPress={() => setOpen(null)} />
          {pages.map((p) => <Button key={p.name} label={p.label} main={p === current} onPress={() => setOpen(p.name)} />)}
        </View>
      ) : null}
      {here ? FEATURES.map(({ name, Above }) => (Above ? <Above key={name} /> : null)) : null}
      {current ? <current.Page /> : FEATURES.map(({ name, Home }) => (Home ? <Home key={name} /> : null))}
    </>
  );
}

interface HeaderProps {
  phone: Phone;
  here: boolean;
  keptAt: number | null;
  mayEdit: boolean;
  onPairAnother: () => void;
}

function Header({ phone, here, keptAt, mayEdit, onPairAnother }: HeaderProps) {
  const [unpairing, setUnpairing] = useState(false);
  const away = `Not connected. Turn on LeafDesk in Leaf’s settings, and type the address it shows if this doesn’t connect by itself.${keptAt ? ` These cards are from ${when(keptAt)}.` : ''}`;
  return (
    <View style={styles.top}>
      <View style={styles.fill}>
        <Title>{phone.name}</Title>
        <Faint>{here ? (mayEdit ? 'Connected' : 'Connected, look only') : away}</Faint>
        {here ? FEATURES.map(({ name, Status }) => (Status ? <Status key={name} /> : null)) : null}
      </View>
      {unpairing ? (
        <>
          <Button label="Keep" onPress={() => setUnpairing(false)} />
          <Button
            label="Unpair"
            main
            onPress={() => {
              setUnpairing(false);
              void host.call('unpair', { phone: phone.id });
            }}
          />
        </>
      ) : (
        <>
          <Button label="Unpair" onPress={() => setUnpairing(true)} />
          <Button label="Pair another" onPress={onPairAnother} />
        </>
      )}
    </View>
  );
}

const when = (at: number) => new Date(at).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' });

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
