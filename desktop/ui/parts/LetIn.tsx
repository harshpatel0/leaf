import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { Button } from './Button';
import { Field } from './Field';
import { Link } from './Link';
import { Body, Problem } from './Words';

/** Who does it. Keep it the same from one render to the next. */
export interface LetInBy {
  /** An SVG to scan. It holds a secret. */
  code(): Promise<string>;
  /** Ends once it's scanned, or there's another. */
  scanned(): Promise<unknown>;
  /** With the numbers the phone shows, and its address if it can't be found. */
  pair(code: string, address?: string): Promise<unknown>;
}

/** Lets this computer in by Android's wireless debugging: with a code to scan, or numbers to type. */
export function LetIn({ by }: { by: LetInBy }) {
  const [typing, setTyping] = useState(false);
  return typing ? <Numbers by={by} onBack={() => setTyping(false)} /> : <Scan by={by} onType={() => setTyping(true)} />;
}

function Scan({ by, onType }: { by: LetInBy; onType: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let here = true;
    const wait = async () => {
      const svg = await by.code();
      if (!here) return;
      setQr(svg);
      await by.scanned();
      // Paired: the list has it in a moment.
    };
    wait().catch((e: unknown) => {
      if (!here) return;
      setQr(null);
      setProblem(String(e));
    });
    return () => {
      here = false;
    };
  }, [by, tries]);
  return (
    <>
      <Body>Tap “Pair device with QR code” and scan this.</Body>
      {problem ? (
        <>
          <Problem>{problem}</Problem>
          <Button
            label="Show a new code"
            onPress={() => {
              setProblem(null);
              setTries(tries + 1);
            }}
          />
        </>
      ) : null}
      {qr ? (
        <View style={styles.qr}>
          <Image source={{ uri: `data:image/svg+xml,${encodeURIComponent(qr)}` }} style={styles.code} accessibilityLabel="Code to scan in Wireless debugging" />
        </View>
      ) : null}
      <Link label="Type numbers instead" onPress={onType} />
    </>
  );
}

function Numbers({ by, onBack }: { by: LetInBy; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const go = () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    by
      .pair(code, address.trim() || undefined)
      .catch((e: unknown) => setProblem(String(e)))
      .finally(() => setBusy(false));
  };
  return (
    <>
      <Body>Tap “Pair device with pairing code”, and type what it shows.</Body>
      <View style={styles.row}>
        <Field value={code} onChange={setCode} onEnter={go} placeholder="Six numbers" label="Pairing code" width={150} />
        <Field value={address} onChange={setAddress} onEnter={go} placeholder="Address (if it isn’t found)" label="Address and port" width={240} />
      </View>
      {problem ? <Problem>{problem}</Problem> : null}
      <View style={styles.row}>
        <Button main label={busy ? 'Pairing…' : 'Pair'} onPress={go} />
        <Link label="Scan a code instead" onPress={onBack} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  qr: { padding: 10, borderRadius: 16, backgroundColor: '#fff' },
  code: { width: 210, height: 210 },
});
