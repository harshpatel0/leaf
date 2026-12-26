import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';
import { Sheet } from '@/ui/Sheet';

import { host, type ScreenPhone } from '../../link/host';
import { ask, tell, useLink, way } from '../../link/link';
import { LetIn, type LetInBy } from '../../parts/LetIn';
import { Link } from '../../parts/Link';
import { Body, Faint, Problem, Title } from '../../parts/Words';

import { close, look, show, useFinding } from '.';

const OFTEN = 2000;

const BY: LetInBy = {
  code: () => host.call('screen_code'),
  scanned: () => host.call('screen_scanned'),
  pair: (code, address) => host.call('screen_pair', { code, address }),
};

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
        <LetIn by={BY} />
      </View>
      <Faint>Or by cable: turn on USB debugging in Developer options instead (it’s a switch of its own), plug your phone in, and tap Allow on it. On a Samsung, Auto Blocker has to be off first.</Faint>
    </>
  );
}

const styles = StyleSheet.create({
  all: { paddingHorizontal: 22, paddingBottom: 8, gap: 18 },
  step: { gap: 6, alignItems: 'flex-start' },
});
