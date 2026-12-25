import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PageId } from '@/consts/pages';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import type { DeskCard, DeskPhoneStatus } from '@/desk/format';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { CardFrame } from '@/root/CardFrame';
import { cardTitle } from '@/root/registry';
import { PortalHost } from '@/ui/Portal';
import { Surface } from '@/ui/Surface';

import { Button } from './Button';
import { CardGuard } from './CardGuard';
import { loadFont } from './fonts';
import { host } from './host';
import { AddressRow, Pairing } from './Pairing';
import { Notifications } from './Notifications';
import { isConnected, settle, show, start, usePhone } from './phone';

export function App() {
  const colors = useColors();
  const family = useUiStore((state) => state.fontFamily);
  useEffect(() => void loadFont(family), [family]);
  useEffect(() => {
    useUiStore.setState({ currentPage: PageId.Root, settledPage: PageId.Root, nearPage: PageId.Root });
    void start();
  }, []);
  return (
    <GestureHandlerRootView style={styles.fill}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <View style={[styles.fill, { backgroundColor: colors.backgroundSolid }]}>
            <ScrollView contentContainerStyle={styles.page}>
              <Page />
            </ScrollView>
            <Notice />
            <PortalHost />
          </View>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

function Page() {
  const colors = useColors();
  const fonts = useFontFamily();
  const view = usePhone();
  const cards = useRootStore((state) => state.cards);
  /** How many phones there were when "Pair another" was chosen: one more, and it's done. */
  const [pairing, setPairing] = useState<number | null>(null);
  const [unpairing, setUnpairing] = useState(false);
  const phone = view.phones.find((p) => p.id === view.phone);
  const faint = [styles.body, { fontFamily: fonts.regular, color: colors.textMuted }];

  if (view.broken) return <Text style={[styles.body, { fontFamily: fonts.regular, color: colors.danger }]}>{view.broken}</Text>;
  if (!view.started) return <Text style={faint}>Starting… If your system asks to unlock its keychain, allow it: LeafDesk’s key is kept there.</Text>;
  if (!phone || pairing === view.phones.length) return <Pairing onCancel={phone ? () => setPairing(null) : null} />;

  const status = isConnected(view)
    ? [view.may.includes('edit') ? 'Connected' : 'Connected, look only', ...(view.status ? describe(view.status) : [])].join(' · ')
    : `Not connected. Turn on LeafDesk in Leaf’s settings, and type the address it shows if this doesn’t connect by itself.${view.keptAt ? ` These cards are from ${when(view.keptAt)}.` : ''}`;
  return (
    <>
      <View style={styles.top}>
        <View style={styles.fill}>
          <Text style={[styles.name, { fontFamily: fonts.bold, color: colors.text }]}>{phone.name}</Text>
          <Text style={faint}>{status}</Text>
        </View>
        {unpairing ? (
          <>
            <Button label="Keep" onPress={() => setUnpairing(false)} />
            <Button label="Unpair" main onPress={() => { setUnpairing(false); void host.unpair(phone.id); }} />
          </>
        ) : (
          <>
            <Button label="Unpair" onPress={() => setUnpairing(true)} />
            <Button label="Pair another" onPress={() => setPairing(view.phones.length)} />
          </>
        )}
      </View>
      {isConnected(view) ? null : <AddressRow />}
      {view.phones.length > 1 ? (
        <View style={styles.row}>
          {view.phones.map((p) => <Button key={p.id} label={p.name} main={p.id === phone.id} onPress={() => void show(p.id)} />)}
        </View>
      ) : null}
      {view.clashes.map(({ card, title }) => (
        <Surface key={card} material="card" radius={26} style={styles.panel}>
          <Text style={[styles.name, { fontFamily: fonts.bold, color: colors.text }]}>What do you want to keep?</Text>
          <Text style={faint}>{`${title} was changed here and on your phone. You’re seeing this computer’s version.`}</Text>
          <View style={styles.row}>
            <Button label="Your phone’s" onPress={() => settle(card, 'phone')} />
            <Button label="This computer’s" onPress={() => settle(card, 'computer')} />
          </View>
        </Surface>
      ))}
      <Notifications />
      {cards.map((card) => <Card key={card.id} card={card} />)}
      {cards.length === 0 && isConnected(view) ? <Text style={faint}>No cards on your phone’s Root yet.</Text> : null}
    </>
  );
}

function Card({ card }: { card: RootCard }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { phoneOnly } = card as DeskCard;
  if (!phoneOnly) {
    return (
      <CardGuard title={cardTitle(card)} retry={card.data}>
        <CardFrame card={card} />
      </CardGuard>
    );
  }
  return (
    <Surface material="card" radius={26} style={styles.panel}>
      <Text style={[styles.name, { fontFamily: fonts.bold, color: colors.text }]}>{phoneOnly.title}</Text>
      <Text style={[styles.body, { fontFamily: fonts.regular, color: colors.textMuted }]}>
        {[phoneOnly.summary, 'This card works on your phone only.'].filter(Boolean).join('\n')}
      </Text>
    </Surface>
  );
}

function Notice() {
  const colors = useColors();
  const fonts = useFontFamily();
  const notice = usePhone((state) => state.notice);
  useEffect(() => {
    if (!notice) return;
    const gone = setTimeout(() => usePhone.setState({ notice: null }), 6000);
    return () => clearTimeout(gone);
  }, [notice]);
  if (!notice) return null;
  return (
    <Surface material="sheet" radius={22} style={styles.notice}>
      <Text accessibilityLiveRegion="polite" style={[styles.body, { fontFamily: fonts.medium, color: colors.text }]}>{notice}</Text>
    </Surface>
  );
}

const NETWORK = { wifi: 'WiFi', mobile: 'Mobile data', other: 'Online', none: 'No internet' } as const;

const describe = (status: DeskPhoneStatus): string[] => [
  ...(status.battery === null ? [] : [`${status.battery}%${status.charging ? ', charging' : ''}`]),
  NETWORK[status.network],
  ...(status.doNotDisturb ? ['Do Not Disturb'] : status.ringer === 'on' ? [] : [status.ringer === 'vibrate' ? 'Vibrate' : 'Silent']),
  `${Math.round(status.freeGb)} GB free`,
];

const when = (at: number) => new Date(at).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' });

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { width: '100%', maxWidth: 520, alignSelf: 'center', padding: 16, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  panel: { padding: 20, gap: 8 },
  name: { fontSize: 18 },
  body: { fontSize: 14, lineHeight: 20 },
  notice: { position: 'absolute', bottom: 24, alignSelf: 'center', maxWidth: 480, paddingHorizontal: 20, paddingVertical: 14 },
});
