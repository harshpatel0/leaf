import * as Clipboard from 'expo-clipboard';
import { File } from 'expo-file-system';
import { ClipboardPaste, FolderOpen, Sparkles, Trash2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { CardSwitches } from '@/components/settings/RemoteCardsSheet';
import { useRootStore } from '@/data/rootStore';
import { packUrl } from '@/external/address';
import { loadActions, startAfresh } from '@/external/answers';
import { forgetGlance } from '@/external/glance';
import { MAKE_PACK_PROMPT, reviewPrompt } from '@/external/packPrompts';
import { discardPack, packFiles, stageFile, stageText, tidyPacks, type Staged } from '@/external/packs';
import { isHere, remoteData, thisPhone, useRemoteStore, type CardServer, type SourcePack } from '@/external/store';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { canRunPackCode } from '@/native/cardPacks';
import { removeRemoteServer } from '@/root/retireRemote';
import { SmallButton } from '@/root/settingsParts';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';
import { newId } from '@/utils/newId';

/** Settings → Cards & data → Card packs: cards kept on the phone, adding more, and what each is allowed. */
export function CardPacksSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Card packs">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <Packs />
      </ScrollView>
    </Sheet>
  );
}

function Packs() {
  const colors = useColors();
  const fonts = useFontFamily();
  const servers = useRemoteStore((state) => state.servers).filter((server) => server.pack);
  useEffect(() => tidyPacks(), []);
  return (
    <>
      <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>Cards kept on this phone: one XML file, or a zip. Their cards are in Add widget.</Text>
      {servers.map((server) => (
        <PackBlock key={server.id} server={server} pack={server.pack!} />
      ))}
      <AddPack />
    </>
  );
}

const copy = async (text: string, said: string) => {
  haptics.success();
  await Clipboard.setStringAsync(text);
  toast(said);
};

const copyForCheck = (name: string, files: Record<string, string>) => copy(reviewPrompt(name, files, `LEAF-${newId()}`), 'Copied. Paste it to your AI.');

/** What its cards showed goes, everywhere, so they're asked again as things are now. */
function forgetShown(serverId: string): void {
  startAfresh(serverId);
  for (const card of useRootStore.getState().cards) if (remoteData(card).server === serverId) forgetGlance(card.id);
}

/** What allowing each thing means, asked every time one is switched on. */
function warn(name: string, what: 'allowed' | 'online', sites: string[], onYes: () => void): void {
  const [title, text, yes] =
    what === 'allowed'
      ? [`Run ${name}’s code?`, 'Somebody else wrote it, and Leaf can’t check what it does. It could show you things that aren’t true, or links that carry what you typed.\n\nIt isn’t given your files or anything else in Leaf, only what’s on its own cards. Never type a password into one.\n\nIf you don’t know who made it, have it checked first.', 'Run its code']
      : [`Let ${name} use the internet?`, `Its code can send anything you type or set on its cards to:\n\n${sites.join('\n')}\n\nThose sites also see your internet address and when you use the card.`, 'Allow'];
  Alert.alert(title, text, [
    { text: 'Cancel', style: 'cancel' },
    { text: yes, style: 'destructive', onPress: onYes },
  ]);
}

/** The switches for what a pack asks to do. */
function Permissions({ name, code, sites, allowed, online, onChange }: { name: string; code: boolean; sites: string[]; allowed: boolean; online: boolean; onChange: (change: { allowed?: boolean; online?: boolean }) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (!code) return null;
  const can = canRunPackCode();
  const row = (what: 'allowed' | 'online', label: string, about: string, value: boolean, disabled: boolean) => (
    <Surface material="inset" radius={18} style={styles.permission}>
      <View style={styles.fill}>
        <Text style={[styles.cardName, { color: disabled ? colors.textFaint : colors.text, fontFamily: fonts.semibold }]}>{label}</Text>
        <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]}>{about}</Text>
      </View>
      <Switch
        value={value}
        disabled={disabled}
        accessibilityLabel={label}
        onValueChange={(next) => {
          haptics.step();
          if (next) warn(name, what, sites, () => onChange({ [what]: true }));
          else onChange({ [what]: false });
        }}
        trackColor={{ false: colors.borderStrong, true: colors.accent }}
        thumbColor={value ? colors.accentInk : colors.text}
      />
    </Surface>
  );
  return (
    <>
      {row('allowed', 'Run its code', can ? 'In a sandbox' : 'This phone can’t: it needs Android 8 and an up to date WebView', allowed && can, !can)}
      {sites.length ? row('online', 'Use the internet', sites.join(', '), online && allowed && can, !allowed || !can) : null}
    </>
  );
}

function PackBlock({ server, pack }: { server: CardServer; pack: SourcePack }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const count = useRootStore((state) => state.cards.filter((card) => remoteData(card).server === server.id).length);
  const here = isHere(pack);
  const remove = () =>
    Alert.alert(`Remove ${server.name}?`, count === 0 ? 'Leaf deletes this pack.' : `Leaf deletes this pack, and ${count === 1 ? 'its card leaves' : `its ${count} cards leave`} Root.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeRemoteServer(server.id) },
    ]);
  const change = (allowed: { allowed?: boolean; online?: boolean }) => {
    useRemoteStore.getState().allowPack(server.id, allowed);
    forgetShown(server.id);
    void loadActions(server.id);
  };
  const by = [pack.version, pack.author ? `by ${pack.author}` : null].filter(Boolean).join(', ');
  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <View style={styles.fill}>
          <Text style={[styles.name, { color: here ? colors.text : colors.textFaint, fontFamily: fonts.bold }]} numberOfLines={1}>
            {server.name}
          </Text>
          <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={2}>
            {here ? by || pack.about || 'On this phone' : 'Not on this phone. Add it again.'}
          </Text>
        </View>
        <SmallButton onPress={remove}>
          <Trash2 size={15} color={colors.danger} />
        </SmallButton>
      </View>
      {here ? (
        <>
          <Permissions name={server.name ?? 'this pack'} code={pack.code} sites={pack.sites} allowed={pack.allowed} online={pack.online} onChange={change} />
          <CardSwitches server={server} />
          {pack.code ? (
            <View style={styles.start}>
              <SmallButton onPress={() => void packFiles(pack.folder).then((files) => copyForCheck(server.name ?? 'Card pack', files))}>
                <Text style={[styles.note, { color: colors.text, fontFamily: fonts.medium }]}>Copy for an AI to check</Text>
              </SmallButton>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function AddPack() {
  const colors = useColors();
  const fonts = useFontFamily();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [staged, setStaged] = useState<Staged | null>(null);
  // One that's read and not added is deleted when you leave.
  const waiting = useRef<string | null>(null);
  const hold = (next: Staged | null) => {
    if (waiting.current && waiting.current !== next?.folder) discardPack(waiting.current);
    waiting.current = next?.folder ?? null;
    setStaged(next);
  };
  useEffect(
    () => () => {
      if (waiting.current) discardPack(waiting.current);
    },
    [],
  );

  const read = async (get: () => Promise<Staged | null>) => {
    setBusy(true);
    setProblem(null);
    hold(null);
    try {
      hold(await get());
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'That couldn’t be read.');
    } finally {
      setBusy(false);
    }
  };
  const choose = () =>
    read(async () => {
      const picked = await File.pickFileAsync({ mimeTypes: ['application/zip', 'text/xml', 'application/xml', '*/*'] });
      return picked.canceled ? null : stageFile(picked.result);
    });
  const paste = () => read(async () => stageText(await Clipboard.getStringAsync()));

  const button = (label: string, Icon: typeof FolderOpen, onPress: () => void) => (
    <PressableSurface material="inset" radius={18} disabled={busy} onPress={onPress} style={styles.button}>
      <Icon size={16} color={colors.text} />
      <Text style={[styles.cardName, { color: colors.text, fontFamily: fonts.semibold }]}>{label}</Text>
    </PressableSurface>
  );

  return (
    <View style={styles.block}>
      <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bold }]}>Add a pack</Text>
      <View style={styles.head}>
        <View style={styles.fill}>{button('Choose a file', FolderOpen, () => void choose())}</View>
        <View style={styles.fill}>{button('Paste XML', ClipboardPaste, () => void paste())}</View>
      </View>
      {button('Copy a prompt to make one', Sparkles, () => void copy(MAKE_PACK_PROMPT, 'Copied. Paste it to your AI.'))}
      {busy ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
      {problem ? <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{problem}</Text> : null}
      {staged ? (
        <Found
          key={staged.folder}
          staged={staged}
          onDone={(added) => {
            if (added) waiting.current = null;
            hold(null);
          }}
        />
      ) : null}
    </View>
  );
}

/** What's in a pack, before it's added. Nothing is allowed until you switch it on. */
function Found({ staged, onDone }: { staged: Staged; onDone: (added: boolean) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { meta, description, code, folder, files } = staged;
  const same = useRemoteStore((state) => state.servers.find((server) => server.pack && server.name === meta.name));
  const [allow, setAllow] = useState({ allowed: false, online: false });

  const add = () => {
    haptics.success();
    const pack: SourcePack = {
      folder,
      phone: thisPhone(),
      code,
      allowed: code && allow.allowed,
      sites: meta.sites,
      online: code && allow.allowed && allow.online,
      version: meta.version,
      author: meta.author,
      about: meta.about,
    };
    const store = useRemoteStore.getState();
    let id: string;
    if (same) {
      const old = same.pack!.folder;
      store.replacePack(same.id, packUrl(folder), pack, description);
      forgetShown(same.id);
      discardPack(old);
      id = same.id;
    } else id = store.addServer({ url: packUrl(folder), pack, on: description.cards.map((card) => card.kind), titles: {} }, description);
    void loadActions(id);
    toast(same ? 'Replaced.' : 'Added. It’s in Add widget now.');
    onDone(true);
  };

  const note = [styles.note, { color: colors.textMuted, fontFamily: fonts.regular }];
  return (
    <Surface material="inset" radius={18} style={styles.found}>
      <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bold }]}>{meta.name}</Text>
      {meta.about ? <Text style={note}>{meta.about}</Text> : null}
      {meta.author ? <Text style={note}>{`By ${meta.author}`}</Text> : null}
      <Text style={note}>{description.cards.map((card) => card.title).join(', ')}</Text>
      {code ? (
        <>
          <Text style={[styles.cardName, { color: colors.danger, fontFamily: fonts.bold }]}>This pack runs code</Text>
          <Text style={note}>Leaf can’t tell you it’s safe. Only run it if you trust who made it, or have had it checked.</Text>
          <View style={styles.start}>
            <SmallButton selected onPress={() => void copyForCheck(meta.name, files)}>
              <Text style={[styles.note, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Copy for an AI to check</Text>
            </SmallButton>
          </View>
          <Permissions name={meta.name} code sites={meta.sites} allowed={allow.allowed} online={allow.online} onChange={(change) => setAllow((now) => ({ ...now, ...change }))} />
        </>
      ) : null}
      <View style={styles.head}>
        <PressableSurface material="accent" radius={18} onPress={add} style={[styles.button, styles.fill]}>
          <Text style={[styles.cardName, { color: colors.accentInk, fontFamily: fonts.semibold }]}>{same ? `Replace ${meta.name}` : 'Add'}</Text>
        </PressableSurface>
        <SmallButton onPress={() => onDone(false)}>
          <Text style={[styles.note, { color: colors.text, fontFamily: fonts.medium }]}>Cancel</Text>
        </SmallButton>
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 12, gap: 24 },
  block: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fill: { flex: 1 },
  start: { alignSelf: 'flex-start' },
  name: { fontSize: 17 },
  sub: { fontSize: 12 },
  cardName: { fontSize: 15 },
  note: { fontSize: 13, lineHeight: 18 },
  button: { flexDirection: 'row', height: 42, alignItems: 'center', justifyContent: 'center', gap: 8 },
  permission: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingLeft: 16, paddingRight: 10 },
  found: { padding: 14, gap: 10 },
});
