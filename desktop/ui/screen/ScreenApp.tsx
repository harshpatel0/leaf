import {
  ChevronLeft,
  Circle,
  LockOpen,
  Maximize,
  Minimize,
  Minus,
  Moon,
  Power,
  RotateCw,
  Square,
  Sun,
  Volume1,
  Volume2,
  X,
} from 'lucide-react-native';
import { createElement, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useColors } from '@/hooks/useColors';
import { PortalHost } from '@/ui/Portal';

import { wearPlain } from '../features/look';
import { host, type ScreenAbout } from '../link/host';
import { Button } from '../parts/Button';
import { loadFont } from '../parts/fonts';
import { IconButton } from '../parts/IconButton';
import { useKeys } from '../parts/mouse';
import { TitleText } from '../parts/TitleText';
import { Faint } from '../parts/Words';

import { back, followKeys, followMouse, KEYS, press, send, type Size } from './input';
import { Picture } from './picture';
import { read } from './pieces';
import { Sound } from './sound';
import { Unlock, type Asking } from './Unlock';

const TOP = 42;
const BOTTOM = 50;

/** Dragging it moves the window (Tauri looks for this by name), apart from the buttons on it. */
const drag = { dataSet: { tauriDragRegion: 'deep' } } as object;

/** The window with the phone's screen in it. */
export function ScreenApp() {
  const colors = useColors();
  const [about, setAbout] = useState<ScreenAbout | null>(null);
  useEffect(() => {
    void host.call('screen_about').then((is) => {
      if (is.look) {
        wearPlain(is.look);
        void loadFont(is.look.fontFamily);
      }
      setAbout(is);
    });
  }, []);
  return (
    <GestureHandlerRootView style={styles.fill}>
      <View style={[styles.fill, { backgroundColor: colors.backgroundSolid }]}>
        {about ? <Phone about={about} onAbout={setAbout} /> : null}
        <PortalHost />
      </View>
    </GestureHandlerRootView>
  );
}

type How = { is: 'connecting' } | { is: 'on' } | { is: 'ended'; why: string };

function Phone({ about, onAbout }: { about: ScreenAbout; onAbout: (about: ScreenAbout) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = useRef<Size | null>(null);
  const [shape, setShape] = useState<Size | null>(null);
  const [how, setHow] = useState<How>({ is: 'connecting' });
  const [tries, setTries] = useState(0);
  const [full, setFull] = useState(false);
  const [dark, setDark] = useState(about.dark);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  useEffect(() => {
    const on = canvas.current;
    if (!on) return;
    let here = true;
    const end = (why: string) => {
      if (here) setHow({ is: 'ended', why });
    };
    const picture = new Picture(on, end);
    const sound = about.sound ? new Sound() : null;
    const wake = () => sound?.wake();
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    const hear = (bytes: ArrayBuffer) => {
      const piece = here ? read(bytes) : null;
      if (piece?.is === 'sound') sound?.take(piece.data);
      else if (piece?.is === 'size') {
        size.current = { width: piece.width, height: piece.height };
        setShape(size.current);
        setHow({ is: 'on' });
      } else if (piece) picture.take(piece);
    };
    host.watchScreen(hear, end).catch((e: unknown) => end(String(e)));
    return () => {
      here = false;
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
      picture.end();
      sound?.end();
    };
  }, [about.sound, tries]);

  const on = how.is === 'on';
  useEffect(() => {
    if (!on || !canvas.current) return;
    const stops = [followMouse(canvas.current, () => size.current), followKeys()];
    return () => stops.forEach((stop) => stop());
  }, [on]);

  // The window follows the picture's shape, as big as you've made it.
  useEffect(() => {
    if (shape && !full) fit(shape);
    // Leaving full screen puts the window back by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape]);

  const toggleFull = () => {
    host.fullScreen(!full);
    setFull(!full);
  };
  useKeys(({ key }) => {
    if (key !== 'F11') return false;
    toggleFull();
    return true;
  });

  const unlock = async (pin?: string, remember = false) => {
    if (unlocking) return;
    setAsking(null);
    setUnlocking(true);
    try {
      const went = await host.call('unlock_screen', { pin, remember });
      // The one it remembered is wrong by now, and forgotten.
      if (went === 'wrong') onAbout({ ...about, remembered: false });
      if (went === 'openWithPin' && remember) onAbout({ ...about, remembered: true });
      if (went === 'needsPin' || went === 'wrong') setAsking({ wrong: went === 'wrong' });
    } catch (e) {
      setSaid(String(e));
    }
    setUnlocking(false);
  };
  const forget = () => {
    setAsking(null);
    host.call('forget_pin').then(() => onAbout({ ...about, remembered: false }), (e: unknown) => setSaid(String(e)));
  };
  useEffect(() => {
    if (!said) return;
    const gone = setTimeout(() => setSaid(null), 6000);
    return () => clearTimeout(gone);
  }, [said]);

  return (
    <>
      {full ? null : (
        <View {...drag} style={[styles.top, !host.frame && styles.mac]}>
          <View style={styles.name}>
            <TitleText strong>{about.name}</TitleText>
          </View>
          {host.frame ? (
            <>
              <IconButton bare size={16} Icon={Minus} label="Minimise" onPress={host.frame.minimise} />
              <IconButton bare size={13} Icon={Square} label="Maximise" onPress={host.frame.maximise} />
              <IconButton bare size={16} Icon={X} label="Close" onPress={host.frame.close} />
            </>
          ) : null}
        </View>
      )}
      <View style={styles.screen}>
        {createElement('canvas', { ref: canvas, 'aria-label': `${about.name}’s screen`, style: { maxWidth: '100%', maxHeight: '100%', touchAction: 'none', visibility: on ? 'visible' : 'hidden', borderRadius: full ? 0 : 14 } })}
        {on ? null : (
          <View style={styles.over}>
            <Faint centre>{how.is === 'ended' ? how.why : 'Connecting to your phone…'}</Faint>
            {how.is === 'ended' ? (
              <Button
                main
                label="Try again"
                onPress={() => {
                  setHow({ is: 'connecting' });
                  setTries(tries + 1);
                }}
              />
            ) : null}
          </View>
        )}
        {said ? <View style={[styles.said, { backgroundColor: colorsOver }]}><TitleText strong>{said}</TitleText></View> : null}
      </View>
      <View style={styles.bottom}>
        <Do Icon={ChevronLeft} label="Back (Esc, or right click)" on={on} go={back} />
        <Do Icon={Circle} label="Home (middle click)" on={on} go={() => press(KEYS.home)} size={15} />
        <Do Icon={Square} label="Recent apps" on={on} go={() => press(KEYS.recents)} size={14} />
        <View style={styles.gap} />
        <Do Icon={LockOpen} label={unlocking ? 'Unlocking…' : 'Unlock your phone'} on={on && !unlocking} go={() => void unlock()} />
        <Do Icon={Power} label="Lock or wake your phone" on={on} go={() => press(KEYS.power)} />
        <Do Icon={Volume1} label="Quieter" on={on} go={() => press(KEYS.quieter)} />
        <Do Icon={Volume2} label="Louder" on={on} go={() => press(KEYS.louder)} />
        <Do Icon={RotateCw} label="Turn it" on={on} go={() => send({ do: 'rotate' })} />
        <Do
          Icon={dark ? Sun : Moon}
          label={dark ? 'Turn your phone’s own screen on' : 'Turn your phone’s own screen off'}
          on={on}
          go={() => {
            send({ do: 'light', on: dark });
            setDark(!dark);
          }}
        />
        <Do Icon={full ? Minimize : Maximize} label={full ? 'Leave full screen (F11)' : 'Full screen (F11)'} on={on} go={toggleFull} />
      </View>
      <Unlock asking={asking} about={about} onClose={() => setAsking(null)} onPin={(pin, remember) => void unlock(pin, remember)} onForget={forget} />
    </>
  );
}

const colorsOver = '#000B';

function Do({ Icon, label, on, go, size = 18 }: { Icon: typeof Power; label: string; on: boolean; go: () => void; size?: number }) {
  return (
    <IconButton
      bare
      hinted
      size={size}
      Icon={Icon}
      label={label}
      disabled={!on}
      onPress={() => {
        go();
        // Or the next Enter you type presses it again.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }}
    />
  );
}

/** What it was last set to, by its longer side: turning the phone keeps it that big. */
let long: number | null = null;

function fit({ width, height }: Size) {
  const room = { width: window.screen.availWidth * 0.95, height: window.screen.availHeight * 0.92 - TOP - BOTTOM };
  // As you've dragged it, or the first time as tall as fits well.
  const now = long === null ? null : Math.max(window.innerWidth, window.innerHeight - TOP - BOTTOM);
  const wanted = now ?? room.height * 0.95;
  const scale = Math.min(wanted / Math.max(width, height), room.width / width, room.height / height);
  long = wanted;
  host.fit(Math.max(340, Math.round(width * scale)), Math.round(height * scale) + TOP + BOTTOM);
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  top: { height: TOP, flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 16, paddingRight: 6, cursor: 'auto', userSelect: 'none' } as object,
  mac: { paddingLeft: 84 },
  name: { flex: 1, minWidth: 0 },
  screen: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' },
  over: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 28 },
  said: { position: 'absolute', bottom: 14, maxWidth: '90%', borderRadius: 16, paddingHorizontal: 16, paddingVertical: 10 },
  bottom: { height: BOTTOM, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  gap: { flex: 1 },
});
