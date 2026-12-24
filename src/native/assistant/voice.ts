import * as Speech from 'expo-speech';
import { PermissionsAndroid, Platform } from 'react-native';

type VoiceEvents = {
  onVoiceResult: (event: { text: string; final: boolean }) => void;
  onVoiceEnd: () => void;
  onVoiceError: (event: { code: number }) => void;
};
type Subscription = { remove: () => void };
type VoiceEngine = {
  voiceAvailable?(): boolean;
  startListening?(language: string): boolean;
  stopListening?(): boolean;
  cancelListening?(): boolean;
  addListener?<K extends keyof VoiceEvents>(name: K, listener: VoiceEvents[K]): Subscription;
};

function engine(): VoiceEngine | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('assistant-module') as { default: VoiceEngine }).default;
  } catch {
    return null;
  }
}

/** Whether this phone can recognise speech without the network (this build has it, Android 13+, and an on-device speech pack). */
export function voiceAvailable(): boolean {
  try {
    return Platform.OS === 'android' && engine()?.voiceAvailable?.() === true;
  } catch {
    return false;
  }
}

export interface VoiceHandlers {
  /** What's been heard so far (`final`: it's the finished sentence). */
  onText: (text: string, final: boolean) => void;
  /** Listening stopped (it finished, or couldn't). `error` is Android's code when it failed. */
  onStop: (error?: number) => void;
}

/** Quietly drops the listeners of the listening in progress (a cancelled one sends no last event to do it). */
let dropCurrent: (() => void) | null = null;

/**
 * Listens on the phone (never online) and reports what it hears. Asks for the microphone the first time. Returns a function
 * that stops it, or null when voice isn't available or the microphone isn't allowed.
 */
export async function listen(handlers: VoiceHandlers): Promise<(() => void) | null> {
  const native = engine();
  if (!native?.startListening || !native.addListener || !voiceAvailable()) return null;
  const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  if (granted !== PermissionsAndroid.RESULTS.GRANTED) return null;
  let ended = false;
  const subs: Subscription[] = [];
  const drop = () => {
    ended = true;
    if (dropCurrent === drop) dropCurrent = null;
    subs.forEach((s) => s.remove());
  };
  const finish = (error?: number) => {
    if (ended) return;
    drop();
    handlers.onStop(error);
  };
  dropCurrent?.();
  dropCurrent = drop;
  subs.push(
    native.addListener('onVoiceResult', ({ text, final }) => {
      handlers.onText(text, final);
      if (final) finish();
    }),
    native.addListener('onVoiceError', ({ code }) => finish(code)),
  );
  if (!native.startListening('')) {
    finish(-1);
    return null;
  }
  return () => {
    // Lets it finish what it heard; the final result (or an error) ends it.
    try {
      native.stopListening?.();
    } catch {
      finish();
    }
  };
}

/** Cancels any listening in progress without a result. */
export function cancelListening() {
  try {
    engine()?.cancelListening?.();
  } catch {
    // Nothing was listening.
  }
  dropCurrent?.();
}

/** What's read out for an answer: the sentence, then its first lines - short enough to listen to. */
export function spokenText(say: string, lines: string[] = []): string {
  const parts = [say, ...lines.slice(0, 3)].map((s) => s.replace(/[“”]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const text = parts.map((p) => (/[.!?]$/.test(p) ? p : `${p}.`)).join(' ');
  return text.length > 400 ? `${text.slice(0, 397)}…` : text;
}

/** Reads `text` aloud (replacing anything being read). */
export function speak(text: string) {
  if (!text) return;
  try {
    void Speech.stop();
    Speech.speak(text, { language: 'en-AU', rate: 1.0 });
  } catch {
    // No speech engine: the answer is on screen anyway.
  }
}

export function stopSpeaking() {
  try {
    void Speech.stop();
  } catch {
    // Nothing was speaking.
  }
}
