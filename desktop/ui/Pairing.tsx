import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TextInput, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

import { Button } from './Button';
import { host } from './host';

/** Shows a code for the phone's camera, for as long as this is open. */
export function Pairing({ onCancel }: { onCancel: (() => void) | null }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [code, setCode] = useState<{ qr: string; seconds: number } | null>(null);
  /** Counts the codes asked for: each lasts a few minutes. */
  const [round, setRound] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const body = [styles.body, { fontFamily: fonts.regular, color: colors.textMuted }];

  useEffect(() => {
    let next: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    host.beginPairing().then(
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
  useEffect(() => () => void host.cancelPairing(), []);

  return (
    <View style={styles.page}>
      <Text style={[styles.title, { fontFamily: fonts.bold, color: colors.text }]}>Pair your phone</Text>
      <Text style={body}>With your phone on the same WiFi, scan this with its camera app and open the link in Leaf.</Text>
      <View style={styles.qr}>
        {code ? <Image source={{ uri: `data:image/svg+xml,${encodeURIComponent(code.qr)}` }} style={styles.code} accessibilityLabel="Pairing code" /> : null}
      </View>
      <Text style={body}>Phone not found? Type the address Leaf shows under LeafDesk.</Text>
      <AddressRow />
      {problem ? <Text style={[body, { color: colors.danger }]}>{problem}</Text> : null}
      {onCancel ? <Button label="Cancel" onPress={onCancel} /> : null}
    </View>
  );
}

/** For networks where the phone can't be found by itself. */
export function AddressRow() {
  const colors = useColors();
  const fonts = useFontFamily();
  const [address, setAddress] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const connect = () => host.tryAddress(address.trim()).then(() => setProblem(null), (e: unknown) => setProblem(String(e)));
  return (
    <>
      <View style={styles.row}>
        <TextInput
          value={address} onChangeText={setAddress} onSubmitEditing={connect} placeholder="192.168.1.20:41234" placeholderTextColor={colors.textMuted}
          accessibilityLabel="Your phone’s address" style={[styles.input, { fontFamily: fonts.regular, color: colors.text, borderColor: colors.textMuted }]}
        />
        <Button label="Connect" onPress={connect} />
      </View>
      {problem ? <Text style={[styles.body, { fontFamily: fonts.regular, color: colors.danger }]}>{problem}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', gap: 16, paddingVertical: 32 },
  title: { fontSize: 24 },
  body: { fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 400 },
  // White whatever the theme: some cameras can't read a light code on dark.
  qr: { width: 272, height: 272, padding: 16, borderRadius: 24, backgroundColor: '#fff' },
  code: { width: 240, height: 240 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { height: 44, width: 210, borderRadius: 22, borderWidth: 1, paddingHorizontal: 16, fontSize: 15 },
});
