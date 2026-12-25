import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';

import { host, type ScreenPhone } from '../../link/host';
import { connected, useLink } from '../../link/link';
import { usePrefs } from '../../link/prefs';
import { Faint, Title } from '../../parts/Words';

import { switchCable } from '.';

const OFTEN = 2000;

/** What's in the way, in the order you'd meet it. */
const NOW: Record<ScreenPhone['state'] | 'none', string> = {
  none: 'No phone found on a cable. USB debugging has a switch of its own in Developer options, apart from Wireless debugging. On a Samsung, turn off Auto Blocker first (Settings, Security and privacy). Still nothing? Try another cable or port, as some only charge, and on Windows install Samsung’s USB driver.',
  asking: 'Your phone is asking whether to allow this computer. Unlock it and tap Allow.',
  away: 'Your phone is plugged in but not answering. Unplug it and plug it in again.',
  ready: 'Your phone is plugged in and allows this computer. If it doesn’t connect, open Leaf and switch on Cable under LeafDesk.',
};

/** In LeafDesk's settings. */
export function CableChoice() {
  const cable = usePrefs((state) => state.cable);
  return (
    <View style={styles.all}>
      <Title>Cable</Title>
      <Faint>For when there’s no WiFi. Everything works, photos and files too.</Faint>
      <Row
        variant="toggle"
        label="Connect by cable"
        description="Turn on USB debugging on your phone, and Cable in Leaf’s settings under LeafDesk. Your phone asks whether to allow this computer"
        value={cable}
        onValueChange={(on) => void switchCable(on)}
      />
      {cable ? <Seen /> : null}
    </View>
  );
}

function Seen() {
  const here = useLink(connected);
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    let next: ReturnType<typeof setTimeout>;
    let shown = true;
    const again = async () => {
      const says = await host.call('cable_state').then((state) => state ?? 'none', (e: unknown) => ({ why: String(e) }));
      if (!shown) return;
      setNow(typeof says === 'object' ? `${says.why}.` : says === 'ready' && here ? 'Your phone is plugged in and connected. The cable takes over whenever WiFi goes.' : NOW[says]);
      next = setTimeout(() => void again(), OFTEN);
    };
    void again();
    return () => {
      shown = false;
      clearTimeout(next);
    };
  }, [here]);
  return now ? <Faint>{now}</Faint> : null;
}

const styles = StyleSheet.create({ all: { gap: 10 } });
