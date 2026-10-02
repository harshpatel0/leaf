import { CornerDownLeft, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { ask, type Reply } from '@/assistant/answer';
import { naasActive, useAssistantSheet } from '@/assistant/store';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { WIDGETS } from '@/root/registry';
import { fetchNo } from '@/root/widgets/NoWidget';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

const EXAMPLES = ['When’s my next train?', 'What’s on my shopping list?', 'How’s the weather?', 'What’s playing?', 'What can you do?'];

/** The note that goes wherever the assistant is introduced. */
export const ASSISTANT_NOTE =
  'Leaf Assistant is not an AI or an LLM. It matches your words against a short fixed list of things it can do, entirely on this phone. It never connects to the internet by itself, and it only reads what’s already on your cards.';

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

function AssistantBody({ seed, onClose }: { seed: string; onClose: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [query, setQuery] = useState(seed);
  // Opened from the search bar with a question already typed: answered on the first frame.
  const [reply, setReply] = useState<Reply | null>(() => (seed.trim() ? ask(seed) : null));
  const [asked, setAsked] = useState(seed.trim());

  const submit = (text: string) => {
    const question = text.trim();
    if (!question) return;
    haptics.tick();
    setQuery(question);
    setAsked(question);
    const answer = ask(question);
    setReply(answer);
    // Can't be resolved, and the setting says to ask the No card (NaaS): its answer replaces the explanation.
    if (answer?.unresolved && naasActive()) {
      setReply({ ...answer, say: 'Asking the No card…', lines: [], source: null, jump: null, jumpLabel: null });
      fetchNo()
        .then((no) => setReply({ ...answer, say: no, source: 'From the No card (NaaS) - this one came from the internet', understood: true, type: 'no' }))
        .catch(() => setReply(answer));
    }
    // "Open my notes" is a request to go there.
    if (answer?.autoJump && answer.jump) {
      answer.jump();
      onClose();
    }
  };

  const Icon = reply?.type ? WIDGETS[reply.type].Icon : Sparkles;

  return (
    <View style={styles.body}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {reply ? (
          <Surface material="inset" radius={22} style={styles.reply}>
            <Text style={[styles.asked, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={2}>
              {asked}
            </Text>
            <View style={styles.sayRow}>
              <Icon size={22} color={reply.understood ? colors.accent : colors.textFaint} />
              <Text style={[styles.say, { color: reply.understood ? colors.text : colors.textMuted, fontFamily: fonts.bold }]}>{reply.say}</Text>
            </View>
            {reply.lines.map((line) => (
              <Text key={line} style={[styles.line, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                {line}
              </Text>
            ))}
            {reply.source ? <Text style={[styles.source, { color: colors.textFaint, fontFamily: fonts.medium }]}>{reply.source}</Text> : null}
            {reply.jump && reply.jumpLabel ? (
              <PressableSurface
                material="accent"
                radius={16}
                style={styles.jump}
                onPress={() => {
                  haptics.confirm();
                  reply.jump?.();
                  onClose();
                }}
              >
                <Text style={[styles.jumpLabel, { color: colors.accentInk, fontFamily: fonts.bold }]} numberOfLines={1}>
                  {reply.jumpLabel}
                </Text>
              </PressableSurface>
            ) : null}
          </Surface>
        ) : (
          <View style={styles.examples}>
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>Ask about your cards. Try:</Text>
            {EXAMPLES.map((example) => (
              <Pressable key={example} onPress={() => submit(example)} style={({ pressed }) => [styles.example, pressed && styles.pressed]}>
                <Text style={[styles.exampleText, { color: colors.text, fontFamily: fonts.medium }]}>{example}</Text>
              </Pressable>
            ))}
          </View>
        )}
        <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>{ASSISTANT_NOTE}</Text>
      </ScrollView>
      <Surface material="inset" radius={26} style={styles.field}>
        <Sparkles size={18} color={colors.textFaint} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Ask your cards"
          placeholderTextColor={colors.textFaint}
          returnKeyType="go"
          onSubmitEditing={() => submit(query)}
          autoFocus={!seed.trim()}
          style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
        />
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
  sayRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  say: { flex: 1, fontSize: 22, lineHeight: 28 },
  line: { fontSize: 14, lineHeight: 20 },
  source: { fontSize: 11, letterSpacing: 0.4, marginTop: 2 },
  jump: { alignSelf: 'flex-start', paddingHorizontal: 18, paddingVertical: 11, marginTop: 6 },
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
