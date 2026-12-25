import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { create } from 'zustand';

import { Sheet } from '@/ui/Sheet';

import { Button } from './Button';
import { Field } from './Field';
import { Problem } from './Words';

interface Question {
  title: string;
  /** What's in the field to start with. */
  name: string;
  button: string;
  /** Fails with words for a person: then you can try another. */
  onName: (name: string) => Promise<void>;
}

const useQuestion = create<{ question: Question | null }>()(() => ({ question: null }));
const close = () => useQuestion.setState({ question: null });

export const askName = (question: Question): void => useQuestion.setState({ question });

/** Mounted once, in App. */
export function AskName() {
  const { question } = useQuestion();
  return (
    <Sheet visible={question !== null} onClose={close} title={question?.title}>
      {question ? <Asked question={question} /> : null}
    </Sheet>
  );
}

function Asked({ question }: { question: Question }) {
  const [name, setName] = useState(question.name);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const answer = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    try {
      await question.onName(name.trim());
      close();
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  };
  // As a file manager does: typing replaces the name and leaves what kind of file it is.
  const end = question.name.lastIndexOf('.') > 0 ? question.name.lastIndexOf('.') : question.name.length;
  return (
    <View style={styles.all}>
      <Field value={name} onChange={setName} onEnter={() => void answer()} label="Name" placeholder="Name" select={[0, end]} />
      {problem ? <Problem>{`${problem}.`}</Problem> : null}
      <View style={styles.buttons}>
        <Button label="Cancel" onPress={close} />
        <Button main label={question.button} onPress={() => void answer()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { paddingHorizontal: 22, gap: 14 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
});
