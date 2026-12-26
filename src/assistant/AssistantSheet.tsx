import { CornerDownLeft, Mic, Sparkles, Square } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useCalendarCache } from '@/root/widgets/calendar/upcoming';
import { ask, type Act, type ActResult, type Reply } from '@/assistant/answer';
import { pickSuggestions } from '@/assistant/suggestions';
import { naasActive, useAssistantSheet, useAssistantStore } from '@/assistant/store';
import { runAsAssistant } from '@/data/requestLog';
import { cancelListening, listen, speak, spokenText, stopSpeaking, voiceAvailable } from '@/native/assistant/voice';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { WIDGETS } from '@/root/registry';
import { fetchNo } from '@/root/widgets/NoWidget';
import { nextNo } from '@/root/widgets/noCache';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';


/** The note that goes wherever the assistant is introduced. */
const ASSISTANT_NOTE =
  'Leaf Assistant is not an AI or an LLM. It matches your words against a short fixed list of things it can do, entirely on this phone. It never connects to the internet by itself, and it only reads what’s already on your cards.';

/** With the embedding model on, the plain "not an AI" wording is no longer the whole story: it's a tiny natural language processor. */
const ASSISTANT_NOTE_NLP =
  'Leaf Assistant is a small, hyper-specific natural language processor - not a chatbot or an LLM, and it can’t write anything. It turns your words into numbers and matches them against a short fixed list of things it can do, entirely on this phone. It never connects to the internet by itself, and it only reads what’s already on your cards.';

/** The note to show: the embedding model's wording while that's on, the plain one otherwise. */
export function useAssistantNote(): string {
  return useAssistantStore((state) => state.embedding) ? ASSISTANT_NOTE_NLP : ASSISTANT_NOTE;
}

/**
 * Ask your cards a question. The answer is a fixed sentence filled in from a card (never written by the
 * assistant), with a button to jump to that card; a question it can't answer gets a plain explanation.
 */
export function AssistantSheet() {
  const open = useAssistantSheet((s) => s.open);
  const hide = useAssistantSheet((s) => s.hide);
  const seed = useAssistantSheet((s) => s.seed);
  const nonce = useAssistantSheet((s) => s.nonce);
  const close = () => {
    Keyboard.dismiss();
    hide();
  };
  return (
    <Sheet visible={open} onClose={close} title="Leaf Assistant">
      <AssistantBody key={nonce} seed={seed} onClose={close} />
    </Sheet>
  );
}

/** How long after the last keystroke the answer updates. The assistant is quick, so this is only to skip mid-word flicker. */
const LIVE_DELAY_MS = 160;

/** A lookup that couldn't get online is tried again this often, for this many tries (then only when you come back to Leaf). */
const RETRY_MS = 4_000;
const RETRIES = 45;

function AssistantBody({ seed, onClose }: { seed: string; onClose: () => void }) {
  const note = useAssistantNote();
  const colors = useColors();
  const fonts = useFontFamily();
  const [query, setQuery] = useState(seed);
  // What's being answered: follows the field a moment after typing stops, or at once on submit. Opened from the
  // search bar with a question already typed, it's answered on the first frame.
  const [asked, setAsked] = useState(seed.trim());
  // The answer read at the moment of submit (fresh from the cards), which stands in for the typing-time one.
  const [submitted, setSubmitted] = useState<{ q: string; reply: Reply | null } | null>(null);
  const [done, setDone] = useState<({ q: string } & ActResult) | null>(null);
  // An act whose answer arrives when it finishes (a temporary card) is working on this question.
  const [working, setWorking] = useState<string | null>(null);
  const [naas, setNaas] = useState<{ q: string; reply: Reply } | null>(null);
  // Voice: listening on the phone (never online); a question that was spoken is answered out loud too.
  const [listening, setListening] = useState(false);
  const stopListening = useRef<(() => void) | null>(null);
  const spokenQuestion = useRef<string | null>(null);
  const alive = useRef(true);
  const [canSpeak] = useState(() => voiceAvailable());
  // A fresh handful of things to try each time the sheet opens, only for cards that are on.
  const [examples] = useState(() => pickSuggestions(8, Math.random()));
  // The calendar is read from the phone a moment after it is asked about: answer again when it arrives.
  const calendarVersion = useCalendarCache((state) => state.version);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const typed = useMemo(() => (asked ? ask(asked) : null), [asked, calendarVersion]);
  const base = submitted && submitted.q === asked ? submitted.reply : typed;
  // A question that can't be resolved gets a NaaS quote straight away - no Enter needed - when that's switched on.
  // (A "Look up…" offer doesn't stop it: the No arrives and the offer stays beside it.)
  const wantsNaas = !!base?.unresolved && (!base.act || !!base.act.offer) && asked.length >= 3 && naasActive();
  const naasDone = naas && naas.q === asked ? naas.reply : null;
  const reply = naasDone ?? (wantsNaas && base ? { ...base, say: 'Asking the No card…', lines: [], source: null, jump: null, jumpLabel: null, act: null } : base);
  const finished = done && done.q === asked ? done : null;
  const busy = working === asked;

  // Live answers: typing updates the reply after a short pause. Looking is all it does - anything that DOES
  // something (a timer, a task) waits for go or a tap.
  useEffect(() => {
    const q = query.trim();
    if (q === asked) return;
    const timer = setTimeout(() => setAsked(q), q ? LIVE_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [query, asked]);

  useEffect(() => {
    if (!wantsNaas || !base || naasDone) return;
    let cancelled = false;
    // From the cache first: a fresh no is only a chance (100% for a new Leaf, falling to 5% as nos are saved), or when there's no other one saved.
    runAsAssistant(['no'], () => nextNo(fetchNo))
      .then(({ reason, fresh }) => {
        if (!cancelled) {
          setNaas({
            q: asked,
            reply: { ...base, say: reason, source: fresh ? 'From the No card (NaaS) - this one came from the internet' : 'From the No card (NaaS) - saved from earlier, nothing went online', understood: true, type: 'no', act: base.act },
          });
        }
      })
      .catch(() => {
        if (!cancelled) setNaas({ q: asked, reply: base });
      });
    return () => {
      cancelled = true;
    };
  }, [wantsNaas, asked, base, naasDone]);

  /** Do what an act offers (start the timer, add the task, turn the card on), then say it's done. */
  const performAct = useCallback(
    (act: Act, question: string) => {
      haptics.success();
      if (act.shows) setWorking(question);
      void Promise.resolve(act.run())
        .then((found) => {
          // Some acts report what they found (a temporary card read); the rest just say it's done.
          setDone({ q: question, say: found?.say ?? act.doneSay, lines: found?.lines, then: found?.then, more: found?.more, offline: found?.offline });
          if (spokenQuestion.current === question && useAssistantStore.getState().speakReplies) speak(spokenText(found?.say ?? act.doneSay, found?.lines));
          // Something to say instead of being done: it stays to say it.
          if (act.closes && !found) onClose();
        })
        .catch(() => setDone({ q: question, say: 'That didn’t work - try opening the card.' }))
        .finally(() => setWorking((w) => (w === question ? null : w)));
    },
    [onClose],
  );
  // Couldn't get online: the answer turns up by itself once there's a connection, without asking again.
  const waiting = finished?.offline && !busy ? finished : null;
  useEffect(() => {
    if (!waiting?.then) return;
    const { q, then } = waiting;
    let stopped = false;
    let asking = false;
    let tries = 0;
    const again = () => {
      if (asking || AppState.currentState !== 'active') return;
      asking = true;
      void Promise.resolve(then.run())
        .then((found) => {
          if (stopped || !found || found.offline) return;
          haptics.success();
          setDone({ q, ...found });
          if (spokenQuestion.current === q && useAssistantStore.getState().speakReplies) speak(spokenText(found.say, found.lines));
        })
        .catch(() => {})
        .finally(() => {
          asking = false;
        });
    };
    const timer = setInterval(() => {
      if (++tries > RETRIES) clearInterval(timer);
      else again();
    }, RETRY_MS);
    // Back from Settings, or the notification shade closed: where a connection gets switched on.
    const back = [AppState.addEventListener('change', again), AppState.addEventListener('focus', again)];
    return () => {
      stopped = true;
      clearInterval(timer);
      back.forEach((s) => s.remove());
    };
  }, [waiting]);

  const perform = useCallback(
    (answer: Reply, question: string) => {
      if (answer.act) performAct(answer.act, question);
    },
    [performAct],
  );

  // Opened with a request already typed ("set a timer for 5 minutes"): it was submitted over there, so do it now.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !seed.trim()) return;
    seeded.current = true;
    const answer = ask(seed);
    if (answer?.autoJump && answer.jump) {
      answer.jump();
      onClose();
    } else if (answer?.act?.auto) perform(answer, seed.trim());
  }, [seed, onClose, perform]);

  const submit = (text: string, byVoice = false) => {
    const question = text.trim();
    if (!question) return;
    haptics.step();
    spokenQuestion.current = byVoice ? question : null;
    setQuery(question);
    setAsked(question);
    setNaas(null);
    const answer = ask(question);
    setSubmitted({ q: question, reply: answer });
    // Asked out loud: the answer is read out too (an act that runs now reads what it did when it's done, below).
    if (byVoice && answer && useAssistantStore.getState().speakReplies && !answer.act?.auto) speak(spokenText(answer.say, answer.lines));
    // Asked to do something that only touches this phone: do it.
    if (answer?.act?.auto) perform(answer, question);
    // "Open my notes" is a request to go there.
    if (answer?.autoJump && answer.jump) {
      answer.jump();
      onClose();
    }
  };

  /** The mic: listen, and when the sentence is done, ask it. Tapping again stops. */
  const toggleVoice = async () => {
    haptics.step();
    stopSpeaking();
    if (listening) {
      stopListening.current?.();
      return;
    }
    Keyboard.dismiss();
    setListening(true);
    const stop = await listen({
      onText: (heard, final) => {
        // Heard for a sheet that has closed: a question here would act a second time.
        if (!alive.current) return;
        setQuery(heard);
        if (final && heard.trim()) submit(heard, true);
      },
      onStop: () => {
        stopListening.current = null;
        setListening(false);
      },
    });
    // Closed while the microphone was being asked for.
    if (!alive.current) {
      cancelListening();
      return;
    }
    if (!stop) {
      setListening(false);
      return;
    }
    stopListening.current = stop;
  };

  // Closing the sheet stops listening and talking.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      cancelListening();
      stopSpeaking();
    };
  }, []);

  const Icon = reply?.type ? WIDGETS[reply.type].Icon : Sparkles;
  const act = reply?.act && !finished && !busy ? reply.act : null;

  return (
    <View style={styles.body}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {reply ? (
          <>
          <Surface material="inset" radius={22} style={styles.reply}>
            <Text style={[styles.asked, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={2}>
              {asked}
            </Text>
            <View style={styles.sayRow}>
              <Icon size={22} color={reply.understood ? colors.accent : colors.textFaint} />
              <Text style={[styles.say, { color: reply.understood ? colors.text : colors.textMuted, fontFamily: fonts.bold }]}>{busy ? 'Working on it…' : (finished?.say ?? reply.say)}</Text>
            </View>
            {busy
              ? null
              : (finished ? (finished.offline ? ['The answer will show here once you’re back online.'] : (finished.lines ?? [])) : reply.lines).map((line) => (
                  <Text key={line} style={[styles.line, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                    {line}
                  </Text>
                ))}
            {reply.source && !((finished || busy) && reply.source.startsWith('Press go')) ? <Text style={[styles.source, { color: colors.textFaint, fontFamily: fonts.medium }]}>{reply.source}</Text> : null}
            <View style={styles.buttons}>
              {finished?.then ? (
                <PressableSurface material="accent" radius={16} style={styles.jump} onPress={() => performAct(finished.then as Act, asked)}>
                  <Text style={[styles.jumpLabel, { color: colors.accentInk, fontFamily: fonts.bold }]} numberOfLines={1}>
                    {finished.then.label}
                  </Text>
                </PressableSurface>
              ) : null}
              {(finished?.more ?? []).map((extra) => (
                <PressableSurface key={extra.label} material="inset" radius={16} style={styles.jump} onPress={() => performAct(extra, asked)}>
                  <Text style={[styles.jumpLabel, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
                    {extra.label}
                  </Text>
                </PressableSurface>
              ))}
              {act ? (
                <PressableSurface material="accent" radius={16} style={styles.jump} onPress={() => perform(reply, asked)}>
                  <Text style={[styles.jumpLabel, { color: colors.accentInk, fontFamily: fonts.bold }]} numberOfLines={1}>
                    {act.label}
                  </Text>
                </PressableSurface>
              ) : null}
              {reply.jump && reply.jumpLabel ? (
                <PressableSurface
                  material={act ? 'inset' : 'accent'}
                  radius={16}
                  style={styles.jump}
                  onPress={() => {
                    haptics.success();
                    reply.jump?.();
                    onClose();
                  }}
                >
                  <Text style={[styles.jumpLabel, { color: act ? colors.text : colors.accentInk, fontFamily: fonts.bold }]} numberOfLines={1}>
                    {reply.jumpLabel}
                  </Text>
                </PressableSurface>
              ) : null}
            </View>
          </Surface>
          {busy
            ? null
            : reply.also.map((other) => {
                const OtherIcon = other.type ? WIDGETS[other.type].Icon : Sparkles;
                return (
                  <Surface key={`${other.type}:${other.say}`} material="inset" radius={22} style={styles.alsoCard}>
                    <View style={styles.sayRow}>
                      <OtherIcon size={18} color={colors.accent} />
                      <Text style={[styles.alsoSay, { color: colors.text, fontFamily: fonts.bold }]}>{other.say}</Text>
                    </View>
                    {other.lines.slice(0, 3).map((line) => (
                      <Text key={line} style={[styles.line, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                        {line}
                      </Text>
                    ))}
                    {other.source ? <Text style={[styles.source, { color: colors.textFaint, fontFamily: fonts.medium }]}>{other.source}</Text> : null}
                    {other.jump && other.jumpLabel ? (
                      <PressableSurface
                        material="inset"
                        radius={16}
                        style={styles.jump}
                        onPress={() => {
                          haptics.success();
                          other.jump?.();
                          onClose();
                        }}
                      >
                        <Text style={[styles.jumpLabel, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
                          {other.jumpLabel}
                        </Text>
                      </PressableSurface>
                    ) : null}
                  </Surface>
                );
              })}
          </>
        ) : (
          <View style={styles.examples}>
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>Ask about your cards, or tell them what to do. Try:</Text>
            {examples.map((example) => (
              <Pressable key={example} onPress={() => submit(example)} style={({ pressed }) => [styles.example, pressed && styles.pressed]}>
                <Text style={[styles.exampleText, { color: colors.text, fontFamily: fonts.medium }]}>{example}</Text>
              </Pressable>
            ))}
          </View>
        )}
        <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>{note}</Text>
      </ScrollView>
      <Surface material="inset" radius={26} style={styles.field}>
        <Sparkles size={18} color={colors.textFaint} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={listening ? 'Listening…' : 'Ask your cards'}
          placeholderTextColor={colors.textFaint}
          returnKeyType="go"
          onSubmitEditing={() => submit(query)}
          autoFocus={!seed.trim()}
          style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
        />
        {canSpeak ? (
          <Pressable onPress={() => void toggleVoice()} hitSlop={10}>
            {listening ? <Square size={17} color={colors.accent} fill={colors.accent} /> : <Mic size={19} color={colors.textMuted} />}
          </Pressable>
        ) : null}
        <Pressable onPress={() => submit(query)} hitSlop={10}>
          <CornerDownLeft size={18} color={colors.textMuted} />
        </Pressable>
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, gap: 12, flexShrink: 1 },
  scroll: { flexShrink: 1 },
  content: { gap: 14, paddingBottom: 4 },
  reply: { padding: 18, gap: 8 },
  asked: { fontSize: 12 },
  alsoCard: { padding: 16, gap: 6 },
  alsoSay: { flex: 1, fontSize: 16, lineHeight: 22 },
  sayRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  say: { flex: 1, fontSize: 22, lineHeight: 28 },
  line: { fontSize: 14, lineHeight: 20 },
  source: { fontSize: 11, letterSpacing: 0.4, marginTop: 2 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  jump: { alignSelf: 'flex-start', paddingHorizontal: 18, paddingVertical: 11 },
  jumpLabel: { fontSize: 14 },
  examples: { gap: 2 },
  hint: { fontSize: 13, paddingBottom: 6 },
  example: { paddingVertical: 10 },
  exampleText: { fontSize: 16 },
  pressed: { opacity: 0.6 },
  note: { fontSize: 11.5, lineHeight: 16 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingHorizontal: 18 },
  input: { flex: 1, fontSize: 16, paddingVertical: 0 },
});
