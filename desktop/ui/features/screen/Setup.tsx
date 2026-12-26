import { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';
import { Sheet } from '@/ui/Sheet';

import { host, type ScreenPhone } from '../../link/host';
import { ask, tell, useLink, way } from '../../link/link';
import { Button } from '../../parts/Button';
import { Field } from '../../parts/Field';
import { Link } from '../../parts/Link';
import { Body, Faint, Problem, Title } from '../../parts/Words';

import { close, look, show, useFinding } from '.';

const OFTEN = 2000;

const HOW: Record<ScreenPhone['state'], (phone: ScreenPhone) => string> = {
  ready: ({ wireless }) => (wireless ? 'Over WiFi' : 'By cable'),
  asking: () => 'Look at your phone: it’s asking whether to allow this computer',
  away: () => 'Not answering. Unplug it and plug it in again, or turn debugging off and on',
};

/** Which phone, and how to let LeafDesk have a new one's screen. */
export function Setup() {
  const { open, kind } = useFinding();
  return (
    <Sheet visible={open} onClose={close} title={kind === 'desktop' ? 'Desktop view' : 'Phone view'}>
      {open ? <Steps /> : null}
    </Sheet>
  );
}

function Steps() {
  const { phones } = useFinding();
  const [trouble, setTrouble] = useState<string | null>(null);
  // It may be plugged in, or allowed, at any moment.
  useEffect(() => {
    let next: ReturnType<typeof setTimeout>;
    let here = true;
    const again = async () => {
      await look().then(() => setTrouble(null), (e: unknown) => setTrouble(String(e)));
      if (here) next = setTimeout(() => void again(), OFTEN);
    };
    void again();
    return () => {
      here = false;
      clearTimeout(next);
    };
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.all}>
      {trouble ? <Problem>{trouble}</Problem> : null}
      {phones.map((phone) => (
        <Row key={phone.hardware} variant="nav" label={phone.name} description={HOW[phone.state](phone)} onPress={() => (phone.state === 'ready' ? void show(phone) : tell(HOW[phone.state](phone)))} />
      ))}
      {phones.some((phone) => phone.state === 'ready') ? null : <Guide />}
    </ScrollView>
  );
}

/** Opens one of the phone's own settings, on the phone. */
const onPhone = (which: 'about' | 'developer') => void ask('setting', { which }).catch((e: unknown) => tell(e instanceof Error ? e.message : String(e)));

function Guide() {
  const now = useLink(way);
  return (
    <>
      {now === 'direct' ? <Problem>WiFi Direct is open, but your phone’s Wireless debugging isn’t on. Android only keeps that on while your phone is on a WiFi network, any one. Without one, use a cable.</Problem> : null}
      <Faint>This uses Android’s own debugging, so it has to be turned on once. It lets a computer you allow do almost anything on your phone, so only allow your own.</Faint>
      <View style={styles.step}>
        <Title>1. Turn on Developer options</Title>
        <Body>In About phone, tap Build number seven times. On a Samsung, it’s under Software information.</Body>
        <Link label="Open About phone on your phone" onPress={() => onPhone('about')} />
      </View>
      <View style={styles.step}>
        <Title>2. Turn on Wireless debugging</Title>
        <Body>It’s in Developer options, and needs Android 11 or later. Then tap its name to open it. Your phone and this computer have to be on the same WiFi.</Body>
        <Link label="Open Developer options on your phone" onPress={() => onPhone('developer')} />
      </View>
      <View style={styles.step}>
        <Title>3. Let this computer in</Title>
        <Pair />
      </View>
      <Faint>Or by cable: turn on USB debugging in Developer options instead (it’s a switch of its own), plug your phone in, and tap Allow on it. On a Samsung, Auto Blocker has to be off first.</Faint>
    </>
  );
}

function Pair() {
  const [typing, setTyping] = useState(false);
  return typing ? <Numbers onBack={() => setTyping(false)} /> : <Scan onType={() => setTyping(true)} />;
}

function Scan({ onType }: { onType: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let here = true;
    const wait = async () => {
      const svg = await host.call('screen_code');
      if (!here) return;
      setQr(svg);
      await host.call('screen_scanned');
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
  }, [tries]);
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

function Numbers({ onBack }: { onBack: () => void }) {
  const [code, setCode] = useState('');
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const go = () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    host
      .call('screen_pair', { code, address: address.trim() || undefined })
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
  all: { paddingHorizontal: 22, paddingBottom: 8, gap: 18 },
  step: { gap: 6, alignItems: 'flex-start' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  qr: { padding: 10, borderRadius: 16, backgroundColor: '#fff' },
  code: { width: 210, height: 210 },
});
