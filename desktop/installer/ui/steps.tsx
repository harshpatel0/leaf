import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useColors';

import { Button } from '../../ui/parts/Button';
import { LetIn, type LetInBy } from '../../ui/parts/LetIn';
import { Link } from '../../ui/parts/Link';
import { useInset } from '../../ui/parts/Plate';
import { Body, Faint, Problem, Title } from '../../ui/parts/Words';

import { host, type Phone, type Progress } from './host';
import { again, choose, install, newer, useInstaller } from './store';

const BY: LetInBy = { code: host.code, scanned: host.scanned, pair: host.pair };

/** What's going on, and a little about it. */
function Words({ title, children }: { title: string; children: ReactNode }) {
  return <View style={styles.step}><Title>{title}</Title>{children}</View>;
}

/** No phone yet: how to let this computer reach one. */
export function Guide() {
  const trouble = useInstaller((state) => state.trouble);
  const [wireless, setWireless] = useState(false);
  return (
    <View style={styles.steps}>
      {trouble ? <Problem>{trouble}</Problem> : null}
      <Words title="1. Turn on Developer options">
        <Body>On your phone, open Settings, then About phone, and tap Build number seven times. On a Samsung, it’s under Software information.</Body>
      </Words>
      {wireless ? (
        <>
          <Words title="2. Turn on Wireless debugging">
            <Body>It’s in Developer options, and needs Android 11 or later. Then tap its name to open it. Your phone and this computer have to be on the same WiFi.</Body>
          </Words>
          <Words title="3. Let this computer in">
            <LetIn by={BY} />
          </Words>
        </>
      ) : (
        <>
          <Words title="2. Turn on USB debugging">
            <Body>It’s in Developer options. On a Samsung, Auto Blocker has to be off first.</Body>
          </Words>
          <Words title="3. Plug your phone in">
            <Body>Then tap Allow on your phone when it asks.</Body>
            <Faint>Nothing happening? Some cables only charge, so try another one. A few phones also need their maker’s USB driver on Windows.</Faint>
          </Words>
        </>
      )}
      <View style={styles.links}><Link label={wireless ? 'Use a cable instead' : 'No cable? Use WiFi'} onPress={() => setWireless(!wireless)} /></View>
    </View>
  );
}

/** There's a phone, but it isn't letting this computer in. */
export function Waiting({ phone }: { phone: Phone }) {
  return (
    <View style={styles.steps}>
      <Words title={phone.state === 'asking' ? 'Look at your phone' : 'Your phone isn’t answering'}>
        <Body>{phone.state === 'asking' ? 'It’s asking whether to allow this computer. Tap Allow, and this carries on by itself.' : 'Unplug it and plug it in again, or turn debugging off and on.'}</Body>
      </Words>
    </View>
  );
}

const HOW: Record<Phone['state'], string> = { ready: 'Ready', asking: 'Waiting for you to tap Allow on it', away: 'Not answering' };

export function Which({ phones }: { phones: Phone[] }) {
  const colors = useColors();
  const inset = useInset();
  return (
    <View style={styles.steps}>
      <Title>Which phone?</Title>
      <View style={styles.phones}>
        {phones.map((phone) => (
          <Pressable key={phone.hardware} accessibilityRole="button" onPress={() => choose(phone.hardware)} style={(state) => [styles.phone, { backgroundColor: (state as { hovered?: boolean }).hovered ? colors.borderStrong : inset }]}>
            <Body>{phone.name}</Body>
            <Faint>{phone.leaf ? `Has Leaf ${phone.leaf.version}` : HOW[phone.state]}</Faint>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function Ready({ phone }: { phone: Phone }) {
  const newest = useInstaller((state) => state.newest);
  const offline = useInstaller((state) => state.offline);
  const several = useInstaller((state) => state.phones.length > 1);
  const [problem, setProblem] = useState<string | null>(null);
  if (!newest) {
    return <View style={styles.steps}><Words title={phone.name}>{offline ? <Problem>{offline}</Problem> : <Body>Looking for the newest Leaf.</Body>}</Words></View>;
  }
  const { version, size } = newest;
  const has = phone.leaf?.version;
  const go = () => void install(phone);
  const open = () => void host.open(phone.serial).then(() => setProblem(null), (e: unknown) => setProblem(String(e)));
  const there = has !== undefined && !newer(version, has);
  return (
    <View style={styles.steps}>
      <Words title={phone.name}>
        {there ? (
          <Body>{has === version ? `Leaf ${has} is already on it.` : `It has Leaf ${has}, which is newer than ${version}, the newest one out.`}</Body>
        ) : (
          <Body>{has ? `It has Leaf ${has}. This updates it to ${version} and keeps your cards and settings.` : `Ready for Leaf ${version}.`}</Body>
        )}
        {there ? null : <Faint>{`It downloads from Leaf’s page on GitHub first. That’s ${Math.round(size / 1e6)} MB.`}</Faint>}
      </Words>
      {problem ? <Problem>{problem}</Problem> : null}
      <View style={styles.row}>
        {there ? <Button main label="Open Leaf" onPress={open} /> : <Button main label={has ? 'Update' : 'Install'} onPress={go} />}
        {has === version ? <Button label="Install again" onPress={go} /> : null}
        {several ? <Link label="Another phone" onPress={() => choose(null)} /> : null}
      </View>
    </View>
  );
}

export function Installing({ name, progress: { copying, part } }: { name: string; progress: Progress }) {
  const colors = useColors();
  const sent = copying && part >= 1;
  return (
    <View style={styles.steps}>
      <Title>{sent ? 'Nearly there' : copying ? `Copying Leaf to ${name}` : 'Downloading Leaf'}</Title>
      <View style={[styles.track, { backgroundColor: colors.borderStrong }]} accessibilityRole="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)}>
        <View style={[styles.done, { width: `${part * 100}%`, backgroundColor: colors.accent }]} />
      </View>
      <Faint>{sent ? 'Your phone is installing it. If it asks you something, choose to install.' : 'Keep your phone connected.'}</Faint>
    </View>
  );
}

export function Done({ phone }: { phone: Phone }) {
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <View style={styles.steps}>
      <Words title={phone.leaf ? 'Leaf is up to date' : 'Leaf is on your phone'}>
        <Body>{phone.leaf ? 'Your cards and settings are as you left them.' : 'Open it and it’ll show you around. If you use LeafDesk too, pair your phone there.'}</Body>
        <Faint>You can turn debugging off on your phone now, unless you use Phone view in LeafDesk.</Faint>
      </Words>
      {problem ? <Problem>{problem}</Problem> : null}
      <View style={styles.row}>
        <Button main label="Open Leaf" onPress={() => void host.open(phone.serial).then(() => setProblem(null), (e: unknown) => setProblem(String(e)))} />
        <Button label="Another phone" onPress={again} />
      </View>
    </View>
  );
}

export function Failed({ why, phone }: { why: string; phone: Phone }) {
  return (
    <View style={styles.steps}>
      <Words title="That didn’t work"><Problem>{why}</Problem></Words>
      <View style={styles.row}>
        <Button main label="Try again" onPress={() => void install(phone)} />
        <Button label="Back" onPress={again} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { gap: 18 },
  step: { gap: 6, alignItems: 'flex-start' },
  links: { alignItems: 'flex-start', marginLeft: -6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  phones: { gap: 8 },
  phone: { borderRadius: 18, paddingHorizontal: 18, paddingVertical: 12 },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  done: { height: 10, borderRadius: 5, transitionProperty: 'width', transitionDuration: '250ms' } as object,
});
