import {
  AppWindow,
  ChevronLeft,
  Circle,
  Ellipsis,
  KeyRound,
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
import { createElement, useEffect, useRef, useState, type RefObject } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useColors } from '@/hooks/useColors';
import { PortalHost } from '@/ui/Portal';
import { Sheet } from '@/ui/Sheet';

import { wearPlain } from '../features/look';
import { PasswordPrompt } from '../parts/PasswordPrompt';
import { host, type ScreenAbout, type ScreenDesktop } from '../link/host';
import { usePrefs } from '../link/prefs';
import { Button } from '../parts/Button';
import { loadFont } from '../parts/fonts';
import { IconButton } from '../parts/IconButton';
import { MenuHost, openMenu } from '../parts/Menu';
import { useKeys } from '../parts/mouse';
import { PlainContext } from '../parts/onPage';
import { TitleText } from '../parts/TitleText';
import { Faint } from '../parts/Words';

import { desktopIn, useFilling } from './desktop';
import { back, followKeys, followMouse, followPointer, KEYS, onBack, press, send, type Size } from './input';
import { OpenApp } from './OpenApp';
import { Picture } from './picture';
import { read } from './pieces';
import { Sound } from './sound';
import { Unlock, type Asking } from './Unlock';

const TOP = 42;
/** A button in the bar, and the room kept for the name beside them. */
const SLOT = 35;
const NAME = 72;
/** With nothing to see on a desktop by then, there may be none. */
const EMPTY = 6000;
/** While it's locked, whether it still is. */
const OFTEN = 2500;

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
      <PlainContext.Provider value>
        <View style={[styles.fill, { backgroundColor: colors.backgroundSolid }]}>
          {about?.locked ? <Shut name={about.name} onOpen={() => setAbout({ ...about, locked: false })} /> : null}
          {about && !about.locked ? <Phone about={about} onAbout={setAbout} /> : null}
          <PortalHost />
          <MenuHost />
          <PasswordPrompt />
        </View>
      </PlainContext.Provider>
    </GestureHandlerRootView>
  );
}

interface Control {
  Icon: typeof Power;
  label: string;
  go: () => void;
  size?: number;
}

/**
 * Along the top, as these windows draw their own frame: the name, what you can do with the phone, then the window's own
 * buttons (on a Mac those are on the left already). In a narrow window the last of what you can do is under More.
 */
function Bar({ name, controls = [], on = false, full = false }: { name: string; controls?: Control[]; on?: boolean; full?: boolean }) {
  const { width } = useWindowDimensions();
  const colors = useColors();
  const frame = full ? null : host.frame;
  const mac = !full && !host.frame;
  const room = Math.floor((width - (mac ? 92 : 16) - 6 - (frame ? 3 * SLOT + 9 : 0) - NAME) / SLOT);
  const fits = controls.length <= room ? controls.length : Math.max(0, room - 1);
  const more = controls.slice(fits);
  return (
    <View {...drag} style={[styles.top, mac && styles.mac]}>
      <View style={styles.name}>
        <TitleText strong>{name}</TitleText>
      </View>
      {controls.slice(0, fits).map(({ Icon, label, go, size = 18 }) => (
        <IconButton key={label} bare hinted size={size} Icon={Icon} label={label} disabled={!on} onPress={go} />
      ))}
      {more.length ? (
        <IconButton bare hinted Icon={Ellipsis} label="More" disabled={!on} onPress={(event) => openMenu(event, more.map(({ Icon, label, go }) => ({ Icon, label, onPress: go })))} />
      ) : null}
      {frame ? (
        <>
          {controls.length ? <View style={[styles.line, { backgroundColor: colors.textMuted }]} /> : null}
          <IconButton bare size={16} Icon={Minus} label="Minimise" onPress={frame.minimise} />
          <IconButton bare size={13} Icon={Square} label="Maximise" onPress={frame.maximise} />
          <IconButton bare size={16} Icon={X} label="Close" onPress={frame.close} />
        </>
      ) : null}
    </View>
  );
}

/** Until it knows it's you. Nothing is asked of the phone before then, so there's nothing to see behind it. */
function Shut({ name, onOpen }: { name: string; onOpen: () => void }) {
  const [asking, setAsking] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const ask = async () => {
    setAsking(true);
    setWhy(null);
    const yes = await host.call('unlock_app').catch((e: unknown) => {
      setWhy(`${String(e)}.`);
      return false;
    });
    setAsking(false);
    if (yes) onOpen();
  };
  // By itself, once: you've just opened it.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <Bar name={name} />
      <View style={styles.shut}>
        <Faint centre>{why ?? `${name} is locked.`}</Faint>
        <Button main label={asking ? 'Waiting…' : 'Unlock'} onPress={() => void (asking || ask())} />
      </View>
    </>
  );
}

type How = { is: 'connecting' } | { is: 'on' } | { is: 'ended'; why: string };

function Phone({ about, onAbout }: { about: ScreenAbout; onAbout: (about: ScreenAbout) => void }) {
  const { desktop } = about;
  const colors = useColors();
  const canvas = useRef<HTMLCanvasElement>(null);
  const space = useRef<HTMLElement>(null);
  const began = useRef<ScreenDesktop | null>(null);
  const size = useRef<Size | null>(null);
  const [shape, setShape] = useState<Size | null>(null);
  const [how, setHow] = useState<How>({ is: 'connecting' });
  const [tries, setTries] = useState(0);
  const [full, setFull] = useState(false);
  const [dark, setDark] = useState(about.dark);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [locked, setLocked] = useState(false);
  const [seen, setSeen] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const alone = about.app !== null;

  useEffect(() => {
    const on = canvas.current;
    if (!on) return;
    let here = true;
    const end = (why: string) => {
      if (here) setHow({ is: 'ended', why });
    };
    const picture = new Picture(on, end, () => setSeen(true));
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
    began.current = desktop && space.current ? desktopIn(space.current, usePrefs.getState().screen.quality, alone) : null;
    host.watchScreen(hear, end, began.current).catch((e: unknown) => end(String(e)));
    return () => {
      here = false;
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
      picture.end();
      sound?.end();
    };
  }, [about.sound, alone, desktop, tries]);

  const on = how.is === 'on';
  useEffect(() => {
    if (!on || !canvas.current) return;
    const stops = [(desktop ? followPointer : followMouse)(canvas.current, () => size.current), followKeys(setSaid)];
    return () => stops.forEach((stop) => stop());
  }, [on, desktop]);

  const away = useAway(about.app, on && seen && (alone || !locked));
  useRemembered(about.app);

  // A desktop follows the window, and the window follows a phone's own screen.
  useFilling(space, began, on && desktop);
  useEffect(() => {
    // Android keeps a desktop back while the phone's locked, but not an app by itself, on phones we know of.
    if (!desktop || !on || seen || (locked && !alone)) return;
    const waited = setTimeout(() => setEmpty(true), EMPTY);
    return () => clearTimeout(waited);
  }, [desktop, on, seen, locked, alone]);

  // The window follows the picture's shape, as big as you've made it.
  useEffect(() => {
    if (shape && !full && !desktop) fit(shape);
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

  // Asks by itself when the window opens on a locked phone. After that a button says so, as it locks again on its own.
  const { remembered } = about;
  useEffect(() => {
    if (!on) return;
    let here = true;
    const check = async (first: boolean) => {
      const is = await host.call('screen_locked').catch(() => false);
      if (!here) return;
      setLocked(is);
      if (is && first && !remembered && !alone) setAsking({ wrong: 0 });
    };
    // It's only just been woken.
    const soon = setTimeout(() => void check(true), 800);
    const again = () => void check(false);
    window.addEventListener('focus', again);
    return () => {
      here = false;
      clearTimeout(soon);
      window.removeEventListener('focus', again);
    };
    // Remembering a PIN doesn't make it ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);

  // You may unlock it on the phone itself.
  useEffect(() => {
    if (!on || !locked || unlocking) return;
    let here = true;
    const again = setInterval(() => {
      void host.call('screen_locked').then((is) => {
        if (!here || is) return;
        setLocked(false);
        setAsking(null);
      }, () => {});
    }, OFTEN);
    return () => {
      here = false;
      clearInterval(again);
    };
  }, [on, locked, unlocking]);

  const unlock = async (pin?: string, remember = false) => {
    if (unlocking) return;
    const { changing = false, wrong = 0 } = asking ?? {};
    setAsking(null);
    setUnlocking(true);
    try {
      const went = await host.call('unlock_screen', { pin, remember: remember || changing, check: changing });
      // The one it remembered is wrong by now, and forgotten. One you've typed changes nothing until it works.
      if (went === 'wrong' && !pin) onAbout({ ...about, remembered: false });
      if (went === 'openWithPin' && (remember || changing)) onAbout({ ...about, remembered: true });
      if (went === 'openWithPin' && changing) setSaid('That PIN is right, and remembered from now on.');
      const shut = went === 'needsPin' || went === 'wrong';
      setLocked(shut);
      if (shut) setAsking({ wrong: went === 'wrong' ? wrong + 1 : 0, old: !pin && went === 'wrong', changing });
      else if (went === 'open' && !locked) setSaid('Your phone is already unlocked.');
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

  // An app with a window to itself has nowhere else to go.
  const controls: (Control | false)[] = [
    { Icon: ChevronLeft, label: desktop ? 'Back (Esc)' : 'Back (Esc, or right click)', go: back },
    !alone && { Icon: Circle, label: desktop ? 'Home' : 'Home (middle click)', go: () => press(KEYS.home), size: 15 },
    !alone && { Icon: Square, label: 'Recent apps', go: () => press(KEYS.recents), size: 14 },
    desktop && !alone && { Icon: AppWindow, label: 'Open an app', go: () => setChoosing(true) },
    { Icon: LockOpen, label: unlocking ? 'Unlocking…' : 'Unlock your phone', go: () => void unlock() },
    !!remembered && { Icon: KeyRound, label: 'Change or forget the PIN it remembers', go: () => setAsking({ wrong: 0, changing: true }) },
    !desktop && { Icon: Power, label: 'Lock or wake your phone', go: () => press(KEYS.power) },
    { Icon: Volume1, label: 'Quieter', go: () => press(KEYS.quieter) },
    { Icon: Volume2, label: 'Louder', go: () => press(KEYS.louder) },
    !desktop && { Icon: RotateCw, label: 'Turn it', go: () => send({ do: 'rotate' }) },
    {
      Icon: dark ? Sun : Moon,
      label: dark ? 'Turn phone’s screen on' : 'Turn phone’s screen off',
      go: () => {
        send({ do: 'light', on: dark });
        setDark(!dark);
      },
    },
    { Icon: full ? Minimize : Maximize, label: full ? 'Leave full screen (F11)' : 'Full screen (F11)', go: toggleFull },
  ];

  return (
    <>
      <Bar name={desktop && !alone ? `${about.name}: desktop` : about.name} controls={controls.filter((one) => !!one)} on={on} full={full} />
      <View ref={space as unknown as RefObject<View>} style={styles.screen}>
        {createElement('canvas', { ref: canvas, 'aria-label': `${about.name}’s screen`, style: { ...(desktop ? { width: '100%', height: '100%', objectFit: 'contain' } : { maxWidth: '100%', maxHeight: '100%' }), touchAction: 'none', visibility: on ? 'visible' : 'hidden', borderRadius: full || desktop ? 0 : 14 } })}
        {on ? null : (
          <View style={styles.over}>
            <Faint centre>{how.is === 'ended' ? how.why : 'Connecting to your phone…'}</Faint>
            {how.is === 'ended' ? (
              <Button
                main
                label="Try again"
                onPress={() => {
                  setHow({ is: 'connecting' });
                  setSeen(false);
                  setEmpty(false);
                  setTries(tries + 1);
                }}
              />
            ) : null}
          </View>
        )}
        {away ? (
          <View style={[styles.over, { backgroundColor: colors.backgroundSolid }]}>
            <Faint centre>{`${about.name} isn’t open here any more. It may be on your phone’s own screen.`}</Faint>
            <Button main label="Bring it back" onPress={() => void host.call('screen_app_again').catch((e: unknown) => setSaid(String(e)))} />
          </View>
        ) : null}
        {on && desktop && !alone && empty && !seen && !locked ? (
          <View style={styles.over}>
            <Faint centre>Your phone hasn’t shown a desktop. Not every phone has one of its own, but you can still open an app here.</Faint>
            <OpenApp />
          </View>
        ) : null}
        {said ? <View style={[styles.said, { backgroundColor: colors.backgroundSolid }]}><TitleText strong>{said}</TitleText></View> : null}
      </View>
      <Sheet visible={choosing} onClose={() => setChoosing(false)} title="Open an app">
        {choosing ? <OpenApp onOpened={() => setChoosing(false)} /> : null}
      </Sheet>
      <Unlock asking={asking} about={about} onClose={() => setAsking(null)} onPin={(pin, remember) => void unlock(pin, remember)} onForget={forget} />
    </>
  );
}

/** How often to look whether an app is still in its window, and how soon after Back, which may close it. */
const LOOK = 4000;
const AFTER_BACK = 900;

/** Whether an app has left the window it has to itself. When it was Back that closed it, the window goes too. */
function useAway(app: string | null, on: boolean): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!app || !on) return;
    let here = true;
    let soon: ReturnType<typeof setTimeout>;
    let went = 0;
    let came = false;
    let again = false;
    const look = async () => {
      if (document.hidden) return;
      const has = await host.call('screen_has_app').catch(() => true);
      if (!here) return;
      // An app that was only just closed may not open the first time.
      if (!has && !came && !again) {
        again = true;
        return void host.call('screen_app_again').catch(() => {});
      }
      came ||= has;
      if (!has && Date.now() - went < LOOK) return host.frame ? host.frame.close() : setAway(true);
      setAway(!has);
    };
    const stop = onBack(() => {
      went = Date.now();
      clearTimeout(soon);
      soon = setTimeout(() => void look(), AFTER_BACK);
    });
    const often = setInterval(() => void look(), LOOK);
    return () => {
      here = false;
      stop();
      clearTimeout(soon);
      clearInterval(often);
    };
  }, [app, on]);
  return away && on;
}

/** Keeps how big an app's own window is, for its next time. */
function useRemembered(app: string | null) {
  useEffect(() => {
    if (!app) return;
    let soon: ReturnType<typeof setTimeout>;
    const keep = () => {
      clearTimeout(soon);
      soon = setTimeout(() => {
        const { innerWidth: width, innerHeight: height, screen } = window;
        // Filling the screen isn't a size.
        if (width >= screen.availWidth || width < 340 || height < 340) return;
        usePrefs.setState(({ appSizes }) => ({ appSizes: { ...appSizes, [app]: { width, height } } }));
      }, 600);
    };
    window.addEventListener('resize', keep);
    return () => {
      clearTimeout(soon);
      window.removeEventListener('resize', keep);
    };
  }, [app]);
}

/** What it was last set to, by its longer side: turning the phone keeps it that big. */
let long: number | null = null;

function fit({ width, height }: Size) {
  const room = { width: window.screen.availWidth * 0.95, height: window.screen.availHeight * 0.92 - TOP };
  // As you've dragged it, or the first time as tall as fits well.
  const now = long === null ? null : Math.max(window.innerWidth, window.innerHeight - TOP);
  const wanted = now ?? room.height * 0.95;
  const scale = Math.min(wanted / Math.max(width, height), room.width / width, room.height / height);
  long = wanted;
  host.fit(Math.max(340, Math.round(width * scale)), Math.round(height * scale) + TOP);
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  top: { height: TOP, flexDirection: 'row', alignItems: 'center', gap: 1, paddingLeft: 16, paddingRight: 6, cursor: 'auto', userSelect: 'none' } as object,
  mac: { paddingLeft: 92 },
  name: { flex: 1, minWidth: 0 },
  screen: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' },
  over: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 28 },
  said: { position: 'absolute', bottom: 14, maxWidth: '90%', borderRadius: 16, paddingHorizontal: 16, paddingVertical: 10 },
  shut: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 28 },
  line: { width: 1, height: 18, marginHorizontal: 4, opacity: 0.35 },
});
