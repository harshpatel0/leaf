import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

import { host } from './link/host';
import { Button } from './parts/Button';
import { Field } from './parts/Field';
import { Faint, Problem } from './parts/Words';

/** Shows a code for the phone's camera, for as long as this is open. */
export function Pairing({ onCancel }: { onCancel: (() => void) | null }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [code, setCode] = useState<{ qr: string; seconds: number } | null>(null);
  /** Counts the codes asked for: each lasts a few minutes. */
  const [round, setRound] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let next: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    host.call('begin_pairing').then(
      (made) => {
        if (closed) return;
        setCode(made);
        next = setTimeout(() => setRound((r) => r + 1), made.seconds * 1000);
      },
      (e: unknown) => setProblem(String(e)),
    );
    return () => {
      closed = true;
      clearTimeout(next);
    };
  }, [round]);
  useEffect(() => () => void host.call('cancel_pairing'), []);

  return (
    <View style={styles.page}>
      <Text style={[styles.title, { fontFamily: fonts.bold, color: colors.text }]}>Pair your phone</Text>
      <Faint centre>Put your phone on the same WiFi, or plug it in with USB debugging on. Then scan this with its camera app and open the link in Leaf. You only do this once.</Faint>
      <View style={styles.qr}>
        {code ? <Image source={{ uri: `data:image/svg+xml,${encodeURIComponent(code.qr)}` }} style={styles.code} accessibilityLabel="Pairing code" /> : null}
      </View>
      <Faint centre>Phone not found? Type the address Leaf shows under LeafDesk.</Faint>
      <AddressRow />
      {problem ? <Problem>{problem}</Problem> : null}
      {onCancel ? <Button label="Cancel" onPress={onCancel} /> : null}
    </View>
  );
}

/** For networks where the phone can't be found by itself. */
export function AddressRow() {
  const [address, setAddress] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const connect = () => void host.call('try_address', { address: address.trim() }).then(() => setProblem(null), (e: unknown) => setProblem(String(e)));
  return (
    <>
      <View style={styles.row}>
        <Field value={address} onChange={setAddress} onEnter={connect} placeholder="192.168.1.20:41234" label="Your phone’s address" width={210} />
        <Button label="Connect" onPress={connect} />
      </View>
      {problem ? <Problem>{problem}</Problem> : null}
    </>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', gap: 16, paddingVertical: 32 },
  title: { fontSize: 24 },
  // White whatever the theme: some cameras can't read a light code on dark.
  qr: { width: 272, height: 272, padding: 16, borderRadius: 24, backgroundColor: '#fff' },
  code: { width: 240, height: 240 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
