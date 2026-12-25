import { StyleSheet, View, type AlertButton } from 'react-native';
import { create } from 'zustand';

import { Surface } from '@/ui/Surface';

import { Button } from './Button';
import { askingBox, Over } from './Moving';
import { Faint, Title } from './Words';

interface Question {
  title: string;
  message?: string;
  buttons: AlertButton[];
}

const useAsking = create<{ question: Question | null }>()(() => ({ question: null }));

/** What Leaf's cards call Alert.alert for: a question over the window. */
export const askYou = (title: string, message?: string, buttons: AlertButton[] = [{ text: 'OK' }]): void => useAsking.setState({ question: { title, message, buttons } });

/** Mounted once, last, in App. */
export function Asking() {
  const question = useAsking((state) => state.question);
  if (!question) return null;
  const main = question.buttons.findLastIndex((button) => button.style !== 'cancel');
  return (
    <Over style={styles.over} scrim={<View style={[StyleSheet.absoluteFill, styles.scrim]} />}>
      <Surface material="sheet" radius={26} style={styles.box} aria-modal accessibilityRole="alert" {...askingBox}>
        <Title>{question.title}</Title>
        {question.message ? <Faint>{question.message}</Faint> : null}
        <View style={styles.buttons}>
          {question.buttons.map((button, i) => (
            <Button
              key={i}
              label={button.text ?? 'OK'}
              main={i === main}
              onPress={() => {
                useAsking.setState({ question: null });
                button.onPress?.();
              }}
            />
          ))}
        </View>
      </Surface>
    </Over>
  );
}

const styles = StyleSheet.create({
  over: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  scrim: { backgroundColor: '#0008' },
  box: { width: '100%', maxWidth: 420, padding: 22, gap: 10 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10, paddingTop: 6 },
});
