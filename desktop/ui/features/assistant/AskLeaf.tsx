import { Sparkles } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { fixed } from '@/consts/fixed';
import { useRootStore } from '@/data/rootStore';
import type { DeskReply } from '@/desk/format';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

import { ask } from '../../link/link';
import { openPage } from '../../pages';
import { Button } from '../../parts/Button';
import { Chip } from '../../parts/Chip';
import { Faint } from '../../parts/Words';

import { useAssistant } from '.';

/** After the last key, as on the phone. */
const ANSWER_AFTER = 160;

const close = () => useAssistant.setState({ open: false });

function goTo(card: string) {
  close();
  openPage(null);
  useRootStore.getState().setCollapsed(card, false);
  useRootStore.getState().setFocusCard(card);
}

export function AskLeaf() {
  const { open } = useAssistant();
  return open ? <Panel /> : null;
}

function Panel() {
  const colors = useColors();
  const fonts = useFontFamily();
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState<DeskReply | null>(null);
  /** Said instead of an answer. */
  const [aside, setAside] = useState<string | null>(null);
  const [tries, setTries] = useState<string[]>([]);
  /** Goes up with each thing asked, so a late answer to an earlier one is ignored. */
  const round = useRef(0);
  const field = useRef<TextInput>(null);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    ask('assistant', {}).then(
      ({ on, try: some }) => {
        setTries(some);
        if (!on) setAside('Leaf Assistant is off. You can turn it on in Leaf’s settings, on your phone.');
      },
      (e: Error) => setAside(`${e.message}.`),
    );
    const press = (event: KeyboardEvent) => {
      if (event.key === 'Escape') return close();
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'a') return;
      // A press on a button or the answer leaves the field, and then this would select the whole window.
      event.preventDefault();
      const input = field.current as unknown as HTMLInputElement | null;
      input?.focus();
      input?.select();
    };
    // Before a field gets it, which would keep it.
    window.addEventListener('keydown', press, true);
    return () => {
      clearTimeout(waiting.current);
      window.removeEventListener('keydown', press, true);
    };
  }, []);

  const hear = async (asked: Promise<DeskReply | null>, now: boolean) => {
    const mine = ++round.current;
    try {
      const said = await asked;
      if (mine !== round.current) return;
      setReply(said);
      setAside(said || !now ? null : 'I don’t know that one. I can only answer from your cards, and do a few things with them.');
      if (now && said?.go && said.card) goTo(said.card);
    } catch (e) {
      if (mine !== round.current) return;
      setReply(null);
      setAside(`${(e as Error).message}.`);
    }
  };
  const say = (text: string, now: boolean) => {
    clearTimeout(waiting.current);
    const asked = text.trim();
    if (!asked) {
      round.current++;
      setReply(null);
      setAside(null);
      return;
    }
    const send = (done: boolean) => void hear(ask('say', { question: asked, now: done, keepLook: fixed.on }), done);
    if (now) send(true);
    else waiting.current = setTimeout(() => send(false), ANSWER_AFTER);
  };
  const change = (text: string) => {
    setQuestion(text);
    say(text, false);
  };

  return (
    <View style={styles.over} aria-modal>
      <Pressable accessibilityLabel="Close" onPress={close} style={[StyleSheet.absoluteFill, styles.scrim]} />
      <Surface material="sheet" radius={28} style={styles.box}>
        <View style={styles.top}>
          <Sparkles size={20} color={colors.accentText} />
          <TextInput
            ref={field}
            autoFocus
            value={question}
            onChangeText={change}
            onSubmitEditing={() => say(question, true)}
            submitBehavior="submit"
            // The same for LeafDesk, whose text fields only know this one.
            blurOnSubmit={false}
            placeholder="Ask Leaf"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Ask Leaf Assistant"
            style={[styles.field, { color: colors.text, fontFamily: fonts.medium }]}
          />
        </View>
        {reply || aside || tries.length > 0 ? (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.answer}>
            {aside ? <Faint>{aside}</Faint> : null}
            {reply ? <Said reply={reply} onOffer={(offer) => {
              // Its button goes, and you can carry on typing.
              field.current?.focus();
              void hear(ask('accept', { offer }), true);
            }} /> : null}
            {!question && !aside ? (
              <View style={styles.row}>
                {tries.map((one) => (
                  <Chip
                    key={one}
                    label={one}
                    onPress={() => {
                      field.current?.focus();
                      setQuestion(one);
                      say(one, true);
                    }}
                  />
                ))}
              </View>
            ) : null}
          </ScrollView>
        ) : null}
      </Surface>
    </View>
  );
}

function Said({ reply, onOffer }: { reply: DeskReply; onOffer: (id: string) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { card } = reply;
  return (
    <View style={styles.said}>
      <Text selectable style={[styles.say, { color: colors.text, fontFamily: fonts.medium }]}>{reply.say}</Text>
      {reply.lines.map((line, i) => <Text key={i} selectable style={[styles.line, { color: colors.textMuted, fontFamily: fonts.regular }]}>{line}</Text>)}
      {reply.source ? <Faint>{reply.source}</Faint> : null}
      {card || reply.offers.length > 0 ? (
        <View style={styles.row}>
          {reply.offers.map(({ id, label }) => <Button key={id} label={label} main onPress={() => onOffer(id)} />)}
          {card ? <Button label={reply.cardLabel ?? 'Open the card'} onPress={() => goTo(card)} /> : null}
        </View>
      ) : null}
      {reply.also.map((other, i) => <Said key={i} reply={other} onOffer={onOffer} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  over: { ...StyleSheet.absoluteFill, alignItems: 'center', paddingTop: '11vh', paddingHorizontal: 16 } as object,
  scrim: { backgroundColor: '#0008', cursor: 'auto' } as object,
  box: { width: '100%', maxWidth: 600 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 22 },
  field: { flex: 1, height: 62, fontSize: 19 },
  scroll: { maxHeight: '56vh' } as object,
  answer: { paddingHorizontal: 22, paddingBottom: 20, gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
  said: { gap: 7 },
  say: { fontSize: 17, lineHeight: 24 },
  line: { fontSize: 14, lineHeight: 20 },
});
