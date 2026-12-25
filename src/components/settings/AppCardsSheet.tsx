import { Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { CardSwitches } from '@/components/settings/RemoteCardsSheet';
import { useRootStore } from '@/data/rootStore';
import { refreshDescription } from '@/external/answers';
import { AppIcon } from '@/external/AppIcon';
import { distrustApp, trustApp } from '@/external/apps';
import { isTrusted, remoteData, useRemoteStore, type CardServer } from '@/external/store';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { listCardApps, type CardApp } from '@/native/appCards';
import { removeRemoteServer } from '@/root/retireRemote';
import { SmallButton } from '@/root/settingsParts';
import { offerUninstall } from '@/root/uninstallCardApp';
import { Sheet } from '@/ui/Sheet';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';

/** Settings → Cards & data → App cards: the apps on the phone that offer cards, off until each is trusted. */
export function AppCardsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="App cards">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <Apps />
      </ScrollView>
    </Sheet>
  );
}

function Apps() {
  const colors = useColors();
  const fonts = useFontFamily();
  const servers = useRemoteStore((state) => state.servers);
  const [found, setFound] = useState<CardApp[] | null>(null);

  useEffect(() => {
    let gone = false;
    void listCardApps()
      .catch(() => [])
      .then((apps) => {
        if (gone) return;
        setFound(apps);
        for (const { id, app } of useRemoteStore.getState().servers) {
          const here = app && apps.find((a) => a.packageName === app.packageName);
          if (!app || !here || !isTrusted(app)) continue;
          // An update can rename an app, or change which cards it has.
          if (here.certificate === app.certificate && here.label !== app.label) useRemoteStore.getState().setApp(id, { label: here.label });
          void refreshDescription(id);
        }
      });
    return () => {
      gone = true;
    };
  }, []);

  const note = [styles.note, { color: colors.textMuted, fontFamily: fonts.regular }];
  if (!found) return <ActivityIndicator size="small" color={colors.textMuted} />;
  const gone = servers.filter((server) => server.app && !found.some((app) => app.packageName === server.app?.packageName));
  return (
    <>
      <Text style={note}>
        {found.length + gone.length === 0
          ? 'None of your apps offer cards for Leaf yet. One that does will turn up here by itself.'
          : 'These apps offer cards for Leaf. Once you trust one, its cards are in Add widget.'}
      </Text>
      {found.map((app) => (
        <AppBlock key={app.packageName} found={app} onGone={() => setFound((all) => all?.filter((a) => a !== app) ?? null)} server={servers.find((s) => s.app?.packageName === app.packageName)} />
      ))}
      {gone.map((server) => (
        <GoneBlock key={server.id} server={server} />
      ))}
    </>
  );
}

function AppBlock({ found, server, onGone }: { found: CardApp; server?: CardServer; onGone: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [asking, setAsking] = useState(false);
  const on = !!server?.app && isTrusted(server.app);

  const trust = async () => {
    haptics.success();
    setAsking(true);
    const said = await trustApp(found);
    setAsking(false);
    toast(said ? 'Its cards are in Add widget now.' : `${found.label} didn’t say which cards it has. Try again in a moment.`);
  };
  const ask = () =>
    Alert.alert(
      `Do you trust ${found.label}?`,
      `${
        server?.app && server.app.certificate !== found.certificate ? 'It isn’t from who made it when you last trusted it, so check that you know where it came from.\n\n' : ''
      }It decides what its cards show, and it can see what you tap, type and set on them, and when you use them. It can’t see anything else in Leaf.`,
      [
        { text: 'Not now', style: 'cancel' },
        { text: `Trust ${found.label}`, onPress: () => void trust() },
      ],
    );

  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <AppIcon packageName={found.packageName} size={32} color={colors.text} />
        <View style={styles.fill}>
          <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
            {found.label}
          </Text>
          <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
            {found.packageName}
          </Text>
        </View>
        {asking ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
        <Switch
          value={on}
          disabled={asking}
          onValueChange={(next) => {
            haptics.step();
            if (next) ask();
            else if (server) distrustApp(server.id);
          }}
          trackColor={{ false: colors.borderStrong, true: colors.accent }}
          thumbColor={on ? colors.accentInk : colors.text}
        />
      </View>
      {on && server ? <CardSwitches server={server} /> : null}
      <View style={styles.start}>
        <SmallButton onPress={() => offerUninstall(found, onGone)}>
          <Text style={[styles.uninstall, { color: colors.danger, fontFamily: fonts.medium }]}>Uninstall</Text>
        </SmallButton>
      </View>
    </View>
  );
}

/** An app that's been uninstalled, or has stopped offering cards. */
function GoneBlock({ server }: { server: CardServer }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const count = useRootStore((state) => state.cards.filter((card) => remoteData(card).server === server.id).length);
  const remove = () =>
    Alert.alert(`Remove ${server.app?.label}?`, count === 0 ? 'Leaf forgets this app.' : `Leaf forgets this app, and ${count === 1 ? 'its card leaves' : `its ${count} cards leave`} Root.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeRemoteServer(server.id) },
    ]);
  return (
    <View style={styles.head}>
      <View style={styles.fill}>
        <Text style={[styles.name, { color: colors.textFaint, fontFamily: fonts.bold }]} numberOfLines={1}>
          {server.app?.label}
        </Text>
        <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]}>Not installed, or it no longer offers cards</Text>
      </View>
      <SmallButton onPress={remove}>
        <Trash2 size={15} color={colors.danger} />
      </SmallButton>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 12, gap: 24 },
  block: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fill: { flex: 1 },
  start: { flexDirection: 'row' },
  uninstall: { fontSize: 13 },
  name: { fontSize: 17 },
  sub: { fontSize: 12 },
  note: { fontSize: 13, lineHeight: 18 },
});
