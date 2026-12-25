import { Check, Eye, Plus, RefreshCw, Trash2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { useRootStore } from '@/data/rootStore';
import { checkAddress, hostOf } from '@/external/address';
import { loadActions, refreshDescription } from '@/external/answers';
import { askCard, askDescription } from '@/external/ask';
import { settingValues, viewOf, type CardAnswer, type CardInfo, type Description } from '@/external/format';
import { NamedIcon } from '@/external/NamedIcon';
import { CardParts } from '@/external/Parts';
import { remoteData, useRemoteStore, type CardServer } from '@/external/store';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { removeRemoteServer } from '@/root/retireRemote';
import { SmallButton } from '@/root/settingsParts';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';
import { newId } from '@/utils/newId';

/** Settings → Backup & advanced → Remote cards: what could go wrong, before they're switched on. */
export function confirmRemoteCards(): void {
  Alert.alert(
    'Remote cards come from a server, not from Leaf',
    'Anyone can run one, and Leaf can’t check what it shows. The server sees your internet address, when you use the card, and what you tap, type and set on it.\n\nNever type a password into a remote card, and only add addresses you trust.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Turn on', onPress: () => useRemoteStore.getState().setEnabled(true) },
    ],
  );
}

/** Settings → Backup & advanced → Allow http: what plain http gives up, before it's switched on. */
export function confirmRemoteHttp(): void {
  Alert.alert(
    'Allow http for remote cards?',
    'http isn’t encrypted. On your home network, someone else on the same Wi-Fi could read or change what a card shows and what you type in it. Over Tailscale, Tailscale encrypts it for you.\n\nIt only works for addresses on your home network or Tailscale.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Allow', onPress: () => useRemoteStore.getState().setAllowHttp(true) },
    ],
  );
}

/** Settings → Cards & data → Remote cards: the servers you've added, which of their cards are on, and adding another. */
export function RemoteCardsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const servers = useRemoteStore((state) => state.servers).filter((server) => !server.app);
  return (
    <Sheet visible={visible} onClose={onClose} title="Remote cards">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {servers.map((server) => (
          <ServerBlock key={server.id} server={server} />
        ))}
        <AddServer />
      </ScrollView>
    </Sheet>
  );
}

function ServerBlock({ server }: { server: CardServer }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [checking, setChecking] = useState(false);
  const cards = useRootStore((state) => state.cards);
  const count = cards.filter((card) => card.type === 'remote' && remoteData(card).server === server.id).length;
  const remove = () =>
    Alert.alert(`Remove ${hostOf(server.url)}?`, count === 0 ? 'Leaf forgets this server.' : `Leaf forgets this server, and ${count === 1 ? 'its card leaves' : `its ${count} cards leave`} Root.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeRemoteServer(server.id) },
    ]);
  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <View style={styles.fill}>
          <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
            {server.name ?? hostOf(server.url)}
          </Text>
          <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1} ellipsizeMode="head">
            {hostOf(server.url)}
          </Text>
        </View>
        <SmallButton
          disabled={checking}
          onPress={() => {
            setChecking(true);
            void refreshDescription(server.id).finally(() => setChecking(false));
          }}
        >
          {checking ? <ActivityIndicator size="small" color={colors.textMuted} /> : <RefreshCw size={15} color={colors.text} />}
        </SmallButton>
        <SmallButton onPress={remove}>
          <Trash2 size={15} color={colors.danger} />
        </SmallButton>
      </View>
      <CardSwitches server={server} />
    </View>
  );
}

/** Which of a server's or an app's cards Leaf offers. */
export function CardSwitches({ server }: { server: CardServer }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <>
      {server.cards.map((info) => {
        const on = server.on.includes(info.kind);
        return (
          <Surface key={info.kind} material="inset" radius={18} style={styles.row}>
            <NamedIcon name={info.icon} size={20} color={on ? colors.text : colors.textFaint} />
            <Text style={[styles.fill, styles.cardName, { color: on ? colors.text : colors.textFaint, fontFamily: fonts.semibold }]} numberOfLines={1}>
              {server.titles[info.kind] ?? info.title}
            </Text>
            <Switch
              value={on}
              onValueChange={(next) => {
                haptics.step();
                useRemoteStore.getState().setKindOn(server.id, info.kind, next);
              }}
              trackColor={{ false: colors.borderStrong, true: colors.accent }}
              thumbColor={on ? colors.accentInk : colors.text}
            />
          </Surface>
        );
      })}
    </>
  );
}

interface Found {
  url: string;
  description: Description;
}

function AddServer() {
  const colors = useColors();
  const fonts = useFontFamily();
  const allowHttp = useRemoteStore((state) => state.allowHttp);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  // A slow answer about an address that's since been changed says nothing about the one there now.
  const turn = useRef(0);

  const change = (text: string) => {
    turn.current += 1;
    setAddress(text);
    setBusy(false);
    setProblem(null);
    setFound(null);
  };

  const find = async () => {
    const checked = checkAddress(address, useRemoteStore.getState().allowHttp);
    if (checked.url === null) return setProblem(checked.problem);
    const { url } = checked;
    if (useRemoteStore.getState().servers.some((server) => server.url === url)) return setProblem('You’ve already added that server.');
    turn.current += 1;
    const mine = turn.current;
    setBusy(true);
    setProblem(null);
    setFound(null);
    try {
      const description = await askDescription(url);
      if (turn.current === mine) setFound({ url, description });
    } catch (e) {
      if (turn.current === mine) setProblem(e instanceof Error ? e.message : 'Couldn’t reach the server.');
    } finally {
      if (turn.current === mine) setBusy(false);
    }
  };

  return (
    <View style={styles.block}>
      <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bold }]}>Add a remote card</Text>
      <View style={styles.head}>
        <Surface material="inset" radius={18} style={[styles.field, styles.fill]}>
          <TextInput
            value={address}
            onChangeText={change}
            onSubmitEditing={() => void find()}
            placeholder={allowHttp ? '192.168.1.20:18080' : 'https://cards.example.com'}
            placeholderTextColor={colors.textFaint}
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            accessibilityLabel="Server address"
            style={[styles.input, { color: colors.text, fontFamily: fonts.medium }]}
          />
        </Surface>
        <PressableSurface material="accent" radius={18} disabled={busy || !address.trim()} onPress={() => void find()} style={[styles.find, !address.trim() && styles.dim]}>
          {busy ? <ActivityIndicator size="small" color={colors.accentInk} /> : <Text style={[styles.cardName, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Find</Text>}
        </PressableSurface>
      </View>
      {problem ? <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{problem}</Text> : null}
      {found ? <FoundCards key={found.url} found={found} onAdded={() => change('')} /> : null}
    </View>
  );
}

/** What a server offers, before it's added: all ticked, titles to change, and a look at each. */
function FoundCards({ found, onAdded }: { found: Found; onAdded: () => void }) {
  const { url, description } = found;
  const colors = useColors();
  const fonts = useFontFamily();
  const [on, setOn] = useState(() => description.cards.map((card) => card.kind));
  const [titles, setTitles] = useState<Record<string, string>>({});

  const add = () => {
    haptics.success();
    const typed = Object.fromEntries(
      description.cards.flatMap((card) => {
        const title = titles[card.kind]?.trim();
        return title && title !== card.title ? [[card.kind, title]] : [];
      }),
    );
    // The phrases for Leaf Assistant follow by themselves.
    void loadActions(useRemoteStore.getState().addServer({ url, on, titles: typed }, description));
    toast(on.length === 1 ? 'Added. It’s in Add widget now.' : 'Added. They’re in Add widget now.');
    onAdded();
  };

  return (
    <>
      <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={2} ellipsizeMode="head">
        {`From ${hostOf(url)}`}
      </Text>
      {description.cards.map((card) => (
        <FoundCard
          key={card.kind}
          url={url}
          info={card}
          on={on.includes(card.kind)}
          onToggle={() => {
            haptics.step();
            setOn((now) => (now.includes(card.kind) ? now.filter((kind) => kind !== card.kind) : [...now, card.kind]));
          }}
          title={titles[card.kind] ?? card.title}
          onTitle={(title) => setTitles((now) => ({ ...now, [card.kind]: title }))}
        />
      ))}
      <PressableSurface material="accent" radius={20} disabled={on.length === 0} onPress={add} style={[styles.add, on.length === 0 && styles.dim]}>
        <Plus size={16} color={colors.accentInk} />
        <Text style={[styles.cardName, { color: colors.accentInk, fontFamily: fonts.semibold }]}>{on.length > 1 ? `Add ${on.length} cards` : 'Add'}</Text>
      </PressableSurface>
    </>
  );
}

function FoundCard({ url, info, on, onToggle, title, onTitle }: { url: string; info: CardInfo; on: boolean; onToggle: () => void; title: string; onTitle: (title: string) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [preview, setPreview] = useState<CardAnswer | 'loading' | { problem: string } | null>(null);

  const look = async () => {
    if (preview === 'loading') return;
    if (preview) return setPreview(null);
    setPreview('loading');
    try {
      setPreview(await askCard(url, info.kind, { card: newId(), settings: settingValues(info.settings, {}), state: null }));
    } catch (e) {
      setPreview({ problem: e instanceof Error ? e.message : 'Couldn’t reach the server.' });
    }
  };
  const extras = info.glance && info.assistant ? 'Also in At a Glance and Leaf Assistant' : info.glance ? 'Also in At a Glance' : info.assistant ? 'Also in Leaf Assistant' : null;
  const note = [styles.note, { color: colors.textMuted, fontFamily: fonts.regular }];

  return (
    <Surface material="inset" radius={18} style={styles.found}>
      <View style={styles.head}>
        <Pressable onPress={onToggle} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={title}>
          <View style={[styles.tick, { borderColor: on ? colors.accent : colors.borderStrong, backgroundColor: on ? colors.accent : 'transparent' }]}>
            {on ? <Check size={14} color={colors.accentInk} strokeWidth={3} /> : null}
          </View>
        </Pressable>
        <NamedIcon name={info.icon} size={20} color={colors.text} />
        <TextInput
          value={title}
          onChangeText={onTitle}
          maxLength={80}
          placeholder={info.title}
          placeholderTextColor={colors.textFaint}
          accessibilityLabel="Card title"
          style={[styles.fill, styles.input, styles.cardName, { color: colors.text, fontFamily: fonts.semibold }]}
        />
        <SmallButton onPress={() => void look()} selected={!!preview}>
          {preview === 'loading' ? <ActivityIndicator size="small" color={colors.accentInk} /> : <Eye size={15} color={preview ? colors.accentInk : colors.text} />}
        </SmallButton>
      </View>
      {info.about ? <Text style={note}>{info.about}</Text> : null}
      {extras ? <Text style={note}>{extras}</Text> : null}
      {preview && preview !== 'loading' ? (
        'problem' in preview ? (
          <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{preview.problem}</Text>
        ) : viewOf(preview, 'expanded') ? (
          <CardParts body={viewOf(preview, 'expanded')!} server={url} live onEvent={null} />
        ) : (
          <Text style={note}>{preview.message ?? 'It has nothing to show yet.'}</Text>
        )
      ) : null}
    </Surface>
  );
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 12, gap: 24 },
  block: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fill: { flex: 1 },
  name: { fontSize: 17 },
  sub: { fontSize: 12 },
  cardName: { fontSize: 15 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 54, paddingLeft: 16, paddingRight: 10 },
  field: { height: 40, paddingHorizontal: 14, justifyContent: 'center' },
  input: { fontSize: 15, paddingVertical: 0 },
  find: { height: 40, minWidth: 68, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.5 },
  note: { fontSize: 13, lineHeight: 18 },
  found: { padding: 14, gap: 10 },
  tick: { width: 24, height: 24, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  add: { flexDirection: 'row', height: 42, alignItems: 'center', justifyContent: 'center', gap: 6 },
});
