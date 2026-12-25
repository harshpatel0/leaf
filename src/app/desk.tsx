import { ActivityAction, startActivityAsync } from 'expo-intent-launcher';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { Monitor, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BOTTOM_BAR_SPACE } from '@/consts/layout';
import { useDeskStore } from '@/desk/store';
import { DESK_PROBLEM } from '@/desk/turnOn';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useOnReturn } from '@/hooks/useOnReturn';
import { hasAllFilesAccess, requestAllFilesAccess } from '@/native/apps';
import { allowDeskFiles, askDeskNearby, cancelDeskPairing, checkDeskNearby, pairDesk, setDeskCable, setDeskMay, setDeskNearby, startDesk, stopDesk, unpairDesk, type DeskComputer, type DeskPermission } from '@/native/desk';
import { hasNotificationAccess } from '@/native/notifications';
import { Clip } from '@/showcase/Clip';
import { Row } from '@/ui/Row';
import { PressableSurface, Surface } from '@/ui/Surface';

const NEARBY_PROBLEM = {
  off: 'Your phone’s Bluetooth is off.',
  permission: 'Android calls this “Nearby devices”, and Leaf isn’t allowed to use it yet. Turn this off and on again, or allow it in Android’s settings for Leaf.',
  failed: 'Bluetooth didn’t start. Turn this off and on again.',
} as const;

/**
 * LeafDesk: turn it on for a while, pair a computer, and see or end the pairings. LeafDesk's QR code (leaf://desk?…) opens
 * this, and pairing is only possible from here. Any web page could hold such a link, so nothing happens until you say so.
 */
export default function DeskScreen() {
  const colors = useColors();
  const fonts = useFontFamily();
  const params = useLocalSearchParams<{ v?: string; k?: string; s?: string }>();
  const { on, address, pairing, problem, nearby, nearbyProblem, cable, cableFailed, computers } = useDeskStore();
  const [may, setMay] = useState<DeskPermission[]>(['edit', 'keys']);
  const [access, setAccess] = useState(true);
  const [fileAccess, setFileAccess] = useState(hasAllFilesAccess);
  const [badCode, setBadCode] = useState(false);
  /** The scanned code that has been dealt with, so it isn't offered again. */
  const [usedCode, setUsedCode] = useState<string | null>(null);
  const scanned = params.k && params.s && params.s !== usedCode ? { version: params.v, key: params.k, secret: params.s } : null;
  const focused = useIsFocused();
  const { width } = useWindowDimensions();
  const faint = { fontFamily: fonts.regular, color: colors.textMuted };

  // Leaving this screen ends pairing, so a computer can't slip in later.
  useEffect(() => cancelDeskPairing, []);
  const checkAccess = () => {
    void hasNotificationAccess().then(setAccess);
    setFileAccess(hasAllFilesAccess());
    if (useDeskStore.getState().nearby) checkDeskNearby();
  };
  useEffect(checkAccess, []);
  useOnReturn(checkAccess);

  /** It's switched on even if you say no to Android: then this says why it isn't working. */
  const switchNearby = async (yes: boolean) => {
    if (yes) await askDeskNearby();
    setDeskNearby(yes);
  };

  const pair = ({ key, secret }: { key: string; secret: string }) => {
    setBadCode(!pairDesk(key, secret, may));
    setUsedCode(secret);
  };

  const confirmUnpair = (computer: DeskComputer) =>
    Alert.alert(`Unpair ${computer.name}?`, 'It can’t connect again until you pair it again. Nothing on your phone changes.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unpair', style: 'destructive', onPress: () => unpairDesk(computer.id) },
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

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.backgroundSolid }]} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Text style={[styles.title, { fontFamily: fonts.heavy, color: colors.text }]}>LeafDesk</Text>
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

      <ScrollView contentContainerStyle={styles.content}>
        {/* What it is, until there's a computer paired and you know. */}
        {computers.length === 0 && !scanned ? (
          <>
            <View style={styles.clip}>
              <Clip id="desk" playing={focused} viewWidth={width} viewHeight={Math.round(width * 0.62)} />
            </View>
            <Text style={[styles.lead, { fontFamily: fonts.medium, color: colors.text }]}>Your cards, chats, photos and files, on your computer.</Text>
          </>
        ) : null}
        {scanned ? (
          <Surface material="inset" radius={20} style={styles.panel}>
            <Text style={[styles.heading, { fontFamily: fonts.bold, color: colors.text }]}>Pair this computer?</Text>
            <Text style={[styles.body, faint]}>
              {scanned.version === '1'
                ? 'It will see the cards on Root, notes included, whenever LeafDesk is on. Only go on if you just scanned this code from LeafDesk on your own computer, and not in a public place.'
                : 'That code is from a newer LeafDesk. Update Leaf first.'}
            </Text>
            {scanned.version === '1' ? <Permissions may={may} onChange={setMay} /> : null}
            <View style={styles.buttons}>
              {scanned.version === '1' ? button('Pair', () => pair(scanned), true) : null}
              {button('Cancel', () => setUsedCode(scanned.secret), false)}
            </View>
          </Surface>
        ) : null}

        <Surface material="inset" radius={20} style={styles.panel}>
          <View style={styles.computer}>
            <Monitor size={20} color={on ? colors.accentText : colors.textMuted} />
            <Text style={[styles.heading, styles.fill, { fontFamily: fonts.bold, color: colors.text }]}>
              {pairing ? 'Looking for your computer…' : on ? 'WiFi connection is on' : 'WiFi connection is off'}
            </Text>
          </View>
          <Text style={[styles.body, faint]}>
            {on
              ? `Your paired computers can connect on this WiFi. It turns off after 10 minutes with none connected. If LeafDesk can’t find your phone, type ${address} there.`
              : 'Turn it on to use your cards, photos and files on a paired computer on the same WiFi. Nothing listens on WiFi while it’s off.'}
          </Text>
          <View style={styles.buttons}>{on ? button('Turn off', stopDesk, false) : button('Turn on', startDesk, computers.length > 0)}</View>
        </Surface>
        {problem ? <Text style={[styles.body, { fontFamily: fonts.regular, color: colors.danger }]}>{DESK_PROBLEM[problem]}</Text> : null}
        {badCode ? <Text style={[styles.body, { fontFamily: fonts.regular, color: colors.danger }]}>That isn’t a LeafDesk code.</Text> : null}

        {computers.length > 0 ? (
          <Surface material="inset" radius={20} style={styles.panel}>
            <Row
              variant="toggle"
              label="Bluetooth"
              description="Paired computers nearby can connect by themselves, without WiFi. Cards, notifications and copied text work. Photos and files need WiFi"
              value={nearby}
              onValueChange={(yes) => void switchNearby(yes)}
            />
            {nearby && nearbyProblem ? <Text style={[styles.body, { fontFamily: fonts.regular, color: colors.danger }]}>{NEARBY_PROBLEM[nearbyProblem]}</Text> : null}
            <Row
              variant="toggle"
              label="Cable"
              description="Paired computers can connect by USB cable, without WiFi, for photos and files too. Turn on USB debugging in Android’s developer options, and Connect by cable in LeafDesk’s settings"
              value={cable}
              onValueChange={setDeskCable}
            />
            {cable && cableFailed ? <Text style={[styles.body, { fontFamily: fonts.regular, color: colors.danger }]}>That didn’t start. Turn it off and on again.</Text> : null}
          </Surface>
        ) : null}

        {computers.map((computer) => (
          <Surface key={computer.id} material="inset" radius={20} style={styles.panel}>
            <Text style={[styles.heading, { fontFamily: fonts.bold, color: colors.text }]}>{computer.name}</Text>
            <Text style={[styles.body, faint]}>{!computer.connected ? 'Not connected' : computer.fast ? 'Connected' : 'Connected over Bluetooth'}</Text>
            {computer.wantsWifi ? (
              <>
                <Text style={[styles.body, { fontFamily: fonts.medium, color: colors.text }]}>It wants to use WiFi, for photos and files. Not in a public place.</Text>
                <View style={styles.buttons}>{button('Turn on WiFi connection', startDesk, true)}</View>
              </>
            ) : null}
            <Permissions may={computer.may} onChange={(next) => setDeskMay(computer.id, next)} />
            {computer.may.includes('notifications') && !access ? (
              <Row variant="nav" label="Leaf needs notification access" onPress={() => void startActivityAsync(ActivityAction.NOTIFICATION_LISTENER_SETTINGS)} />
            ) : null}
            {usesFiles(computer) && !fileAccess ? <Row variant="nav" label="Leaf needs access to files" onPress={requestAllFilesAccess} /> : null}
            {computer.files === 'asking' ? (
              <>
                <Text style={[styles.body, { fontFamily: fonts.medium, color: colors.text }]}>
                  It wants to use your {fileWords(computer)}. Say no if this isn’t you.
                </Text>
                <View style={styles.buttons}>
                  {button('Allow this time', () => allowDeskFiles(computer.id, 'yes'), true)}
                  {button('Always allow', () => allowDeskFiles(computer.id, 'always'), false)}
                  {button('Don’t allow', () => allowDeskFiles(computer.id, 'no'), false)}
                </View>
              </>
            ) : usesFiles(computer) ? (
              <>
                {computer.files === 'yes' || computer.files === 'no' ? (
                  <Row
                    variant="toggle"
                    label={`Using your ${fileWords(computer)}`}
                    description="Until LeafDesk turns off"
                    value={computer.files === 'yes'}
                    onValueChange={(yes) => allowDeskFiles(computer.id, yes ? 'yes' : 'no')}
                  />
                ) : null}
                <Row
                  variant="toggle"
                  label={`Always allow your ${fileWords(computer)}`}
                  description="Your phone won’t ask again, so anyone using this computer can open them while LeafDesk is on"
                  value={computer.files === 'always'}
                  onValueChange={(always) => allowDeskFiles(computer.id, always ? 'always' : 'no')}
                />
              </>
            ) : null}
            <View style={styles.buttons}>{button('Unpair', () => confirmUnpair(computer), false)}</View>
          </Surface>
        ))}

        {scanned ? null : (
          <Text style={[styles.body, faint]}>To pair a computer, open LeafDesk on it and scan the code it shows with your phone’s camera app.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const usesFiles = ({ may }: DeskComputer) => may.includes('photos') || may.includes('files');

const fileWords = ({ may }: DeskComputer) => (may.includes('files') ? (may.includes('photos') ? 'photos and files' : 'files') : 'photos');

const PERMISSIONS: { id: DeskPermission; label: string; description: string }[] = [
  { id: 'edit', label: 'Change cards', description: 'Edit notes, tick tasks, start timers' },
  { id: 'notifications', label: 'Notifications', description: 'See, dismiss and reply to them' },
  { id: 'clipboard', label: 'Share clipboard', description: 'What you copy goes both ways. From your phone, only while you’re in Leaf' },
  { id: 'keys', label: 'Keys for services', description: 'Popcorn, Traffic and others use your keys from Connections. They’re kept in the computer’s own password store' },
  { id: 'photos', label: 'Photos', description: 'See and copy them. Your phone asks you each time, unless you always allow it' },
  { id: 'files', label: 'Files', description: 'Look through them, copy them and add more. Your phone asks for this too' },
  { id: 'organise', label: 'Change files', description: 'Rename, move, copy and delete them, and make folders. What’s deleted can’t be brought back' },
];

function Permissions({ may, onChange }: { may: DeskPermission[]; onChange: (may: DeskPermission[]) => void }) {
  // Nothing to change without files.
  return PERMISSIONS.filter(({ id }) => id !== 'organise' || may.includes('files')).map(({ id, label, description }) => (
    <Row key={id} variant="toggle" label={label} description={description} value={may.includes(id)} onValueChange={(on) => onChange(on ? [...may, id] : may.filter((p) => p !== id))} />
  ));
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  fill: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14 },
  title: { fontSize: 28 },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 16, paddingBottom: BOTTOM_BAR_SPACE, gap: 14 },
  clip: { marginHorizontal: -16 },
  lead: { fontSize: 18, lineHeight: 24 },
  panel: { padding: 18, gap: 12 },
  computer: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heading: { fontSize: 18 },
  body: { fontSize: 14, lineHeight: 20 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { height: 44, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 15 },
  disabled: { opacity: 0.5 },
});
