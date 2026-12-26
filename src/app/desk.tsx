import { ActivityAction, startActivityAsync } from 'expo-intent-launcher';
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { BellRing, Bluetooth, Cable, ChevronLeft, Clipboard, Folder, FolderOpen, FolderPen, Image as ImageIcon, KeyRound, Monitor, Pencil, RadioTower, ShieldCheck, Smartphone, TriangleAlert, Unlink, Wifi, X, type LucideIcon } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BOTTOM_BAR_SPACE } from '@/consts/layout';
import { useUiStore } from '@/data/uiStore';
import { useDeskStore } from '@/desk/store';
import { DESK_PROBLEM } from '@/desk/turnOn';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useOnReturn } from '@/hooks/useOnReturn';
import { hasAllFilesAccess, requestAllFilesAccess } from '@/native/apps';
import { allowDeskFiles, askDeskDirect, askDeskNearby, cancelDeskPairing, checkDeskDirect, checkDeskNearby, pairDesk, setDeskCable, setDeskDirect, setDeskMay, setDeskNearby, startDesk, stopDesk, unpairDesk, type DeskComputer, type DeskPermission } from '@/native/desk';
import { hasNotificationAccess } from '@/native/notifications';
import { isDeskClip, type DeskClip } from '@/showcase/clips';
import { ClipStage, DemoContext } from '@/showcase/DemoStage';
import { Row } from '@/ui/Row';
import { BlurOverlay, PressableSurface, Surface } from '@/ui/Surface';

const NEARBY_PROBLEM = {
  off: 'Your phone’s Bluetooth is off',
  permission: null,
  failed: 'That didn’t start. Turn it off and on again',
} as const;

/** From Android 13 the OK for Bluetooth and the one for WiFi Direct are the same question. Before, WiFi Direct would be about your location, which can wait until you want it. */
const TOGETHER = Number(Platform.Version) >= 33;

async function askNearby(): Promise<void> {
  await askDeskNearby();
  const { direct, directAble, directAllowed } = useDeskStore.getState();
  if (TOGETHER && direct && directAble && !directAllowed) await askDeskDirect();
}

/** Android's Back calls `go` while `on`, and only while this screen is in front. */
function useBack(on: boolean, go: () => void) {
  useFocusEffect(
    useCallback(() => {
      if (!on) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        go();
        return true;
      });
      return () => sub.remove();
    }, [on, go]),
  );
}

const WAY = { cable: 'Connected by cable', wifi: 'Connected over WiFi', direct: 'Connected over WiFi Direct', bluetooth: 'Connected over Bluetooth' } as const;

/**
 * LeafDesk: pair a computer, and choose how paired ones may connect. Each has a page of its own for what it may do. LeafDesk's QR code (leaf://desk?…) opens
 * this, and pairing is only possible from here. Any web page could hold such a link, so nothing happens until you say so.
 */
export default function DeskScreen() {
  const colors = useColors();
  const fonts = useFontFamily();
  const params = useLocalSearchParams<{ v?: string; k?: string; s?: string }>();
  const { on, address, pairing, problem, wifi, nearby, nearbyProblem, direct, directAble, directAllowed, directState, cable, cableFailed, computers } = useDeskStore();
  const offerScreenshots = useUiStore((state) => state.offerScreenshots);
  const [may, setMay] = useState<DeskPermission[]>(['edit', 'keys']);
  const [access, setAccess] = useState(true);
  const [fileAccess, setFileAccess] = useState(hasAllFilesAccess);
  const [badCode, setBadCode] = useState(false);
  /** The scanned code that has been dealt with, so it isn't offered again. */
  const [usedCode, setUsedCode] = useState<string | null>(null);
  const scanned = params.k && params.s && params.s !== usedCode ? { version: params.v, key: params.k, secret: params.s } : null;
  const focused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const faint = { fontFamily: fonts.regular, color: colors.textMuted };

  // The question about it is at the top, and this screen may have been open already.
  const list = useRef<Animated.ScrollView>(null);
  useEffect(() => {
    if (params.s) list.current?.scrollTo({ y: 0, animated: false });
  }, [params.s]);

  // Leaving this screen ends pairing, so a computer can't slip in later.
  useEffect(() => cancelDeskPairing, []);
  const checkAccess = () => {
    void hasNotificationAccess().then(setAccess);
    setFileAccess(hasAllFilesAccess());
    if (useDeskStore.getState().nearby) checkDeskNearby();
    checkDeskDirect();
  };
  useEffect(checkAccess, []);
  useOnReturn(checkAccess);

  /** It's switched on even if you say no to Android: then this says why it isn't working. */
  const switchNearby = async (yes: boolean) => {
    if (yes) await askNearby();
    setDeskNearby(yes);
  };

  const switchDirect = async (yes: boolean) => {
    if (yes && !directAllowed) await askDeskDirect();
    setDeskDirect(yes);
  };

  const pair = ({ key, secret }: { key: string; secret: string }) => {
    const good = pairDesk(key, secret, may);
    setBadCode(!good);
    setUsedCode(secret);
    // Asked now, so Bluetooth is there when the WiFi isn't. Pairing carries on meanwhile, and works whatever you answer.
    if (!good) return;
    if (useDeskStore.getState().nearby) void askNearby().then(checkDeskNearby);
    else if (TOGETHER && direct && directAble && !directAllowed) void askDeskDirect();
  };

  /** The computer whose page is open. A code you've just scanned comes first. */
  const [open, setOpen] = useState<string | null>(null);
  // Which way the last change of page went, so the new one slides in from that side.
  const [back, setBack] = useState(false);
  const shown = scanned ? undefined : computers.find(({ id }) => id === open);
  /** The setting you last touched, in the recording at the top. */
  const [asked, setAsked] = useState<DeskClip | null>(null);
  const goBack = () => {
    setBack(true);
    setOpen(null);
    setAsked(null);
  };
  useBack(shown !== undefined, goBack);

  // A question comes before the show.
  const isAsking = !!scanned || pairing || computers.some(({ files, wantsWifi }) => files === 'asking' || wantsWifi);
  const clip = asked ?? (shown ? 'deskCards' : 'desk');

  const nobody = !computers.some((computer) => computer.connected);

  const confirmUnpair = (computer: DeskComputer) =>
    Alert.alert(`Unpair ${computer.name}?`, 'It can’t connect again until you pair it again. Nothing on your phone changes.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unpair', style: 'destructive', onPress: () => { goBack(); unpairDesk(computer.id); } },
    ]);

  const button = (label: string, onPress: () => void, main: boolean, disabled = false) => (
    <PressableSurface
      material={main ? 'accent' : 'inset'}
      radius={22}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, disabled && styles.disabled]}
    >
      <Text style={[styles.buttonText, { fontFamily: fonts.medium, color: main ? colors.accentInk : colors.text }]}>{label}</Text>
    </PressableSurface>
  );

  const icon = (Icon: LucideIcon, wrong = false) => <Icon size={18} color={wrong ? colors.danger : colors.textMuted} />;
  const asksForBluetooth = nearby && nearbyProblem === 'permission';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <BlurOverlay />
      <View style={styles.topBar}>
        {shown ? (
          <PressableSurface material="inset" radius={18} onPress={goBack} hitSlop={12} style={styles.close} accessibilityLabel="Back">
            <ChevronLeft size={18} color={colors.text} />
          </PressableSurface>
        ) : null}
        <Text numberOfLines={1} style={[styles.title, { fontFamily: fonts.heavy, color: colors.text }, shown && styles.beside]}>
          {shown ? shown.name : 'LeafDesk'}
        </Text>
        <PressableSurface
          material="inset"
          radius={18}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          hitSlop={12}
          style={styles.close}
          accessibilityLabel="Close"
        >
          <X size={18} color={colors.text} />
        </PressableSurface>
      </View>

      <DemoContext.Provider value={isAsking || computers.length === 0 ? null : { demo: clip, show: (next) => isDeskClip(next) && setAsked(next) }}>
      {isAsking ? null : (
        <View style={styles.stage}>
          <ClipStage clip={clip} height={Math.round(Math.min(height * 0.32, (width - 32) * 0.625))} playing={focused} />
        </View>
      )}
      <Animated.ScrollView key={shown?.id ?? 'all'} ref={list} entering={(back ? FadeInLeft : FadeInRight).duration(220)} contentContainerStyle={styles.content}>
        {/* What needs an answer is in a card of its own, over everything else. */}
        {scanned ? (
          <Surface material="inset" radius={20} style={styles.panel}>
            <View style={styles.words}>
              <Text style={[styles.heading, { fontFamily: fonts.bold, color: colors.text }]}>Pair this computer?</Text>
              <Text style={[styles.body, faint]}>
                {scanned.version === '1'
                  ? 'It will see the cards on Root, notes included, whenever it’s connected, and connects by itself from now on. Only go on if you just scanned this code from LeafDesk on your own computer, and not in a public place.'
                  : 'That code is from a newer LeafDesk. Update Leaf first.'}
              </Text>
            </View>
            {scanned.version === '1' ? <Permissions may={may} onChange={setMay} /> : null}
            <View style={[styles.words, styles.buttons]}>
              {scanned.version === '1' ? button('Pair', () => pair(scanned), true) : null}
              {button('Cancel', () => setUsedCode(scanned.secret), false)}
            </View>
          </Surface>
        ) : null}

        {pairing ? (
          <Surface material="inset" radius={20} style={styles.panel}>
            <View style={styles.words}>
              <Text style={[styles.heading, { fontFamily: fonts.bold, color: colors.text }]}>Looking for your computer…</Text>
              <Text style={[styles.body, faint]}>
                {on
                  ? `Your phone and computer need to be on the same WiFi, or joined by a USB cable with USB debugging on. If LeafDesk can’t find your phone, type ${address} there.`
                  : 'Your phone isn’t on WiFi. Join the same one as your computer and scan again, or plug your phone in with a USB cable, with USB debugging on in Android’s developer options.'}
              </Text>
              <View style={styles.buttons}>{button('Cancel', cancelDeskPairing, false)}</View>
            </View>
          </Surface>
        ) : null}

        {computers.map((computer) =>
          computer.files === 'asking' ? (
            <Surface key={`files ${computer.id}`} material="inset" radius={20} style={styles.panel}>
              <View style={styles.words}>
                <Text style={[styles.heading, { fontFamily: fonts.bold, color: colors.text }]}>{`Let ${computer.name} use your ${fileWords(computer)}?`}</Text>
                <Text style={[styles.body, faint]}>Say no if this isn’t you.</Text>
                <View style={styles.buttons}>
                  {button('Allow this time', () => allowDeskFiles(computer.id, 'yes'), true)}
                  {button('Always allow', () => allowDeskFiles(computer.id, 'always'), false)}
                  {button('Don’t allow', () => allowDeskFiles(computer.id, 'no'), false)}
                </View>
              </View>
            </Surface>
          ) : null,
        )}

        {computers.map((computer) =>
          computer.wantsWifi ? (
            <Surface key={`wifi ${computer.id}`} material="inset" radius={20} style={styles.panel}>
              <View style={styles.words}>
                <Text style={[styles.heading, { fontFamily: fonts.bold, color: colors.text }]}>{`${computer.name} wants to use WiFi`}</Text>
                <Text style={[styles.body, faint]}>It’s for photos and files. You’ve switched WiFi off for LeafDesk.</Text>
                <View style={styles.buttons}>{button('Turn on WiFi', startDesk, true)}</View>
              </View>
            </Surface>
          ) : null,
        )}

        {problem && !pairing ? <Text style={[styles.note, { fontFamily: fonts.regular, color: colors.danger }]}>{DESK_PROBLEM[problem]}</Text> : null}
        {badCode ? <Text style={[styles.note, { fontFamily: fonts.regular, color: colors.danger }]}>That isn’t a LeafDesk code.</Text> : null}

        {shown ? (
          <>
            <Text style={[styles.note, faint]}>{shown.way ? WAY[shown.way] : 'Not connected'}</Text>
            <Row variant="header" label="What it can do" />
            <Permissions may={shown.may} onChange={(next) => setDeskMay(shown.id, next)} />
            {shown.may.includes('notifications') && !access ? (
              <Row
                variant="nav"
                icon={icon(TriangleAlert, true)}
                label="Notification access"
                description="Leaf needs it to share your notifications"
                value="Allow"
                onPress={() => void startActivityAsync(ActivityAction.NOTIFICATION_LISTENER_SETTINGS)}
              />
            ) : null}
            {usesFiles(shown) && !fileAccess ? (
              <Row variant="nav" icon={icon(TriangleAlert, true)} label="Access to files" description={`Leaf needs it to share your ${fileWords(shown)}`} value="Allow" onPress={requestAllFilesAccess} />
            ) : null}
            {usesFiles(shown) && shown.files !== 'asking' ? (
              <>
                <Row variant="header" label="Asking first" />
                {shown.files === 'yes' || shown.files === 'no' ? (
                  <Row
                    variant="toggle"
                    icon={icon(FolderOpen)}
                    label={`Using your ${fileWords(shown)}`}
                    description="Until it disconnects"
                    value={shown.files === 'yes'}
                    onValueChange={(yes) => allowDeskFiles(shown.id, yes ? 'yes' : 'no')}
                  />
                ) : null}
                <Row
                  variant="toggle"
                  icon={icon(ShieldCheck)}
                  label={`Always allow your ${fileWords(shown)}`}
                  description="Your phone won’t ask again, so anyone using this computer can open them while it’s connected"
                  value={shown.files === 'always'}
                  onValueChange={(always) => allowDeskFiles(shown.id, always ? 'always' : 'no')}
                />
              </>
            ) : null}
            <Row variant="header" label="Pairing" />
            <Row variant="nav" icon={icon(Unlink)} label="Unpair" description="It can’t connect again until you pair it again" onPress={() => confirmUnpair(shown)} />
          </>
        ) : (
          <>
            {/* What it is, until there's a computer paired and you know. */}
            {computers.length === 0 && !scanned ? (
              <Text style={[styles.lead, { fontFamily: fonts.medium, color: colors.text }]}>Your cards, chats, photos and files, on your computer.</Text>
            ) : null}
            {computers.length > 0 ? <Row variant="header" label="Your computers" /> : null}
            {computers.map((computer) => (
              <Row
                key={computer.id}
                variant="nav"
                icon={<Monitor size={18} color={computer.connected ? colors.accent : colors.textMuted} />}
                label={computer.name}
                description={computer.way ? WAY[computer.way] : 'Not connected'}
                onPress={() => {
                  setBack(false);
                  setOpen(computer.id);
                  setAsked(null);
                }}
              />
            ))}
            {scanned ? null : <Text style={[styles.note, faint]}>To pair a computer, open LeafDesk on it and scan the code it shows with your phone’s camera app.</Text>}

            {computers.length > 0 ? (
              <>
                <Row variant="header" label="How it connects" />
                <Row
                  variant="toggle"
                  icon={icon(Cable, cable && cableFailed)}
                  label="Cable"
                  demo="deskPhone"
                  description={cable && cableFailed ? 'That didn’t start. Turn it off and on again' : 'Used first. Needs USB debugging, in Android’s developer options'}
                  value={cable}
                  onValueChange={setDeskCable}
                />
                <Row
                  variant="toggle"
                  icon={icon(Wifi)}
                  label="WiFi"
                  description={on ? `On now. If LeafDesk can’t find your phone, type ${address} there` : 'Used when there’s no cable. Turns on when a paired computer is nearby, and off again when it’s not used'}
                  value={wifi}
                  onValueChange={(yes) => (yes ? startDesk() : stopDesk())}
                />
                {wifi && !on && nobody ? <Row variant="nav" icon={icon(Smartphone)} label="Connect over WiFi now" onPress={startDesk} /> : null}
                <Row
                  variant="toggle"
                  icon={icon(Bluetooth, nearby && !!nearbyProblem)}
                  label="Bluetooth"
                  description={(nearby && nearbyProblem && NEARBY_PROBLEM[nearbyProblem]) || 'Used when there’s no WiFi, and to notice your computer. Photos and copying files need more'}
                  value={nearby}
                  onValueChange={(yes) => void switchNearby(yes)}
                />
                {asksForBluetooth ? (
                  <Row
                    variant="nav"
                    icon={icon(TriangleAlert, true)}
                    label="Nearby devices"
                    description={TOGETHER && directAble && direct ? 'Android’s permission for Bluetooth and WiFi Direct' : 'Android’s permission for Bluetooth'}
                    value="Allow"
                    onPress={() => void switchNearby(true)}
                  />
                ) : null}
                {directAble ? (
                  <Row
                    variant="toggle"
                    icon={icon(RadioTower)}
                    label="WiFi Direct"
                    demo="deskDirect"
                    description={directState === 'on' ? 'On now, for your computer. It closes by itself' : directState === 'opening' ? 'Joining your computer…' : 'Helps Bluetooth with photos, files and your screen. It uses more battery, so it’s only on while it’s needed'}
                    value={direct}
                    onValueChange={(yes) => void switchDirect(yes)}
                  />
                ) : null}
                {directAble && direct && !directAllowed && !(TOGETHER && asksForBluetooth) ? (
                  <Row
                    variant="nav"
                    icon={icon(TriangleAlert, true)}
                    label={TOGETHER ? 'Nearby devices' : 'Location'}
                    description={TOGETHER ? 'Android’s permission for WiFi Direct' : 'WiFi Direct needs it before Android 13. LeafDesk never uses your location'}
                    value="Allow"
                    onPress={() => void switchDirect(true)}
                  />
                ) : null}
              </>
            ) : null}

            {computers.some(({ may }) => may.includes('photos')) ? (
              <>
                <Row variant="header" label="At a Glance on your computer" />
                <Row
                  variant="toggle"
                  icon={icon(ImageIcon)}
                  label="Offer screenshots"
                  demo="deskScreenshot"
                  description="Take one, and LeafDesk offers to copy it, for ten minutes"
                  value={offerScreenshots}
                  onValueChange={useUiStore.getState().setOfferScreenshots}
                />
              </>
            ) : null}
          </>
        )}
      </Animated.ScrollView>
      </DemoContext.Provider>
    </SafeAreaView>
  );
}

const usesFiles = ({ may }: Pick<DeskComputer, 'may'>) => may.includes('photos') || may.includes('files');

const fileWords = ({ may }: DeskComputer) => (may.includes('files') ? (may.includes('photos') ? 'photos and files' : 'files') : 'photos');

const PERMISSIONS: { id: DeskPermission; Icon: LucideIcon; label: string; description: string; demo?: DeskClip }[] = [
  { id: 'edit', Icon: Pencil, label: 'Change cards', description: 'Edit notes, tick tasks, start timers', demo: 'deskCards' },
  { id: 'notifications', Icon: BellRing, label: 'Notifications', description: 'See, dismiss and reply to them', demo: 'deskMessages' },
  { id: 'clipboard', Icon: Clipboard, label: 'Share clipboard', description: 'Text you copy goes both ways, and pictures from your computer. From your phone, only while you’re in Leaf' },
  { id: 'keys', Icon: KeyRound, label: 'Keys for services', description: 'Popcorn, Traffic and others use your keys from Connections. They’re kept in the computer’s own password store' },
  { id: 'photos', Icon: ImageIcon, label: 'Photos', description: 'See and copy them. Your phone asks you each time, unless you always allow it', demo: 'deskPhotos' },
  { id: 'files', Icon: Folder, label: 'Files', description: 'Look through them, copy them and add more. Your phone asks for this too', demo: 'deskFiles' },
  { id: 'organise', Icon: FolderPen, label: 'Change files', description: 'Rename, move, copy and delete them, and make folders. Deleted photos go to your phone’s bin, where it has one. Other files can’t be brought back' },
];

function Permissions({ may, onChange }: { may: DeskPermission[]; onChange: (may: DeskPermission[]) => void }) {
  const colors = useColors();
  // Nothing to change without either.
  return PERMISSIONS.filter(({ id }) => id !== 'organise' || usesFiles({ may })).map(({ id, Icon, label, description, demo }) => (
    <Row key={id} variant="toggle" icon={<Icon size={18} color={colors.textMuted} />} label={label} description={description} demo={demo} value={may.includes(id)} onValueChange={(on) => onChange(on ? [...may, id] : may.filter((p) => p !== id))} />
  ));
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  // As on Settings' own pages.
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 16, paddingTop: 12, paddingBottom: 4 },
  title: { flex: 1, fontSize: 34, marginLeft: 4 },
  beside: { marginLeft: 14 },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  stage: { marginTop: 8 },
  content: { paddingBottom: BOTTOM_BAR_SPACE },
  lead: { fontSize: 18, lineHeight: 24, paddingHorizontal: 20, paddingVertical: 12 },
  note: { fontSize: 13, lineHeight: 18, paddingHorizontal: 20, paddingVertical: 8 },
  // Rows bring their own space at the sides.
  panel: { marginHorizontal: 16, marginVertical: 8, paddingVertical: 18, gap: 8 },
  words: { paddingHorizontal: 20, gap: 12 },
  heading: { fontSize: 18 },
  body: { fontSize: 14, lineHeight: 20 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { height: 44, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 15 },
  disabled: { opacity: 0.5 },
});
