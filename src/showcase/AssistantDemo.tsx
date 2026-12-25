import { Sparkles } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { ask } from '@/assistant/answer';
import { useColors, useIsLightTheme } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

const LETTER_MS = 26;
/** How long an answer stays before the next question asks itself. */
const REST_MS = 2600;

/** Leaf Assistant itself, answering for real. It asks its own questions until you tap one. */
export function AssistantDemo({ playing }: { playing: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const calm = useReducedMotion();
  const light = useIsLightTheme();
  const [taken, setTaken] = useState(false);
  const [turn, setTurn] = useState(0);
  const [typed, setTyped] = useState(0);
  const [question, setQuestion] = useState('What time is it in Tokyo?');
  // The last one does something: it changes the theme, here and now. Only when tapped.
  const questions = ['What time is it in Tokyo?', 'What’s 18% of 64?', 'How many days until Christmas?', light ? 'Switch to the dark theme' : 'Switch to the light theme'];

  const asked = typed >= question.length;
  // Asked again each turn, so the time it gives is the time now.
  const reply = useMemo(() => (asked && turn >= 0 ? ask(question) : null), [asked, question, turn]);

  useEffect(() => {
    if (!playing) return;
    if (!asked) {
      const timer = setTimeout(() => setTyped(calm ? question.length : typed + 1), calm ? 0 : LETTER_MS);
      return () => clearTimeout(timer);
    }
    if (taken || calm) return;
    const timer = setTimeout(() => {
      setTurn(turn + 1);
      setQuestion(questions[(turn + 1) % 3]);
      setTyped(0);
    }, REST_MS);
    return () => clearTimeout(timer);
  });

  const put = (next: string) => {
    haptics.step();
    setTaken(true);
    setTurn(turn + 1);
    setQuestion(next);
    setTyped(0);
  };

  // Something to do rather than say: done once it's been typed out.
  const act = taken ? reply?.act : null;
  useEffect(() => {
    if (!act?.auto) return;
    const timer = setTimeout(() => void act.run(), 250);
    return () => clearTimeout(timer);
    // Once per question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, asked]);

  return (
    <View style={styles.demo}>
      <Surface material="sheet" radius={30} style={styles.sheet}>
        <View style={styles.line}>
          <Sparkles size={22} color={colors.accentText} />
          <Text style={[styles.question, { color: colors.text, fontFamily: fonts.medium }]}>
            {question.slice(0, typed)}
            {asked ? '' : <Text style={{ color: colors.accentText }}>|</Text>}
          </Text>
        </View>
        <View style={styles.answer}>
          {reply ? (
            <Animated.View key={turn} entering={FadeInDown.springify().damping(18).stiffness(180)} exiting={FadeOut.duration(100)} style={styles.said}>
              <Text style={[styles.say, { color: colors.text, fontFamily: fonts.heavy }]}>{act?.auto ? act.doneSay : reply.say}</Text>
              {/* Not where the answer would take you: there's nothing to open here. */}
              {reply.lines.filter((line) => !line.startsWith('Opens ')).slice(0, 2).map((line) => (
                <Text key={line} style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                  {line}
                </Text>
              ))}
            </Animated.View>
          ) : null}
        </View>
      </Surface>
      <View style={styles.chips}>
        {questions.map((text, i) => (
          <Animated.View key={i} entering={ZoomIn.springify().damping(16).delay(200 + i * 70)}>
            <PressableSurface material={text === question ? 'accent' : 'inset'} radius={20} style={styles.chip} onPress={() => put(text)}>
              <Text style={[styles.chipText, { color: text === question ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{text}</Text>
            </PressableSurface>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  demo: { flex: 1, justifyContent: 'center', gap: 22, paddingHorizontal: 20 },
  sheet: { padding: 22, minHeight: 190 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 28 },
  question: { flex: 1, fontSize: 18 },
  answer: { flex: 1, justifyContent: 'center', paddingTop: 16 },
  said: { gap: 6 },
  say: { fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  detail: { fontSize: 15 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, justifyContent: 'center' },
  chip: { height: 40, paddingHorizontal: 16, justifyContent: 'center' },
  chipText: { fontSize: 14 },
});
