import { Globe, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAssistantStore } from '@/assistant/store';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { embeddingState, setEmbeddingModel } from '@/native/assistant';
import { Surface } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';
import { Toggle } from '@/ui/Toggle';

/**
 * The two ways to supercharge Leaf Assistant, as switches: the on-phone embedding model (unpacked from the app when switched on)
 * and searching DuckDuckGo and Wikipedia for what it can't place. Used by the first-run tour and the one-time prompt for people
 * who were already using the assistant; both live in Settings → Leaf Assistant too.
 */
export function SuperchargeOptions() {
  const colors = useColors();
  const fonts = useFontFamily();
  const embedding = useAssistantStore((state) => state.embedding);
  const searching = useAssistantStore((state) => state.answerAnything);
  // The model ships inside the app (0: this build doesn't carry it).
  const [bytes] = useState(() => embeddingState()?.shippedBytes ?? 0);

  const switchEmbedding = (on: boolean) => {
    haptics.step();
    if (!on) {
      setEmbeddingModel(false);
      useAssistantStore.getState().setEmbedding(false);
      return;
    }
    if (bytes <= 0) return toast('This build of Leaf doesn’t include the embedding model');
    if (!setEmbeddingModel(true)) return toast('Couldn’t unpack the embedding model');
    useAssistantStore.getState().setEmbedding(true);
  };

  return (
    <View style={styles.list}>
      <Surface material="inset" radius={22} style={styles.option}>
        <Sparkles size={22} color={colors.accent} />
        <View style={styles.text}>
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>Embedding model</Text>
          <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            {bytes > 0
              ? `A small model (about ${(bytes / 1_000_000).toFixed(1)} MB) that understands many more ways of saying things - “cross bread off the shopping list”, “i’ve bought the fruit”. It runs on this phone and never goes online. Unpacked from Leaf when you switch it on, deleted when you switch it off.`
              : 'Understands many more ways of saying things. This build of Leaf doesn’t include it.'}
          </Text>
        </View>
        <Toggle
          value={embedding}
          onValueChange={switchEmbedding}
          disabled={bytes <= 0 && !embedding}
          trackColor={{ true: colors.accent }}
          thumbColor={embedding ? colors.accentInk : colors.text}
        />
      </Surface>
      <Surface material="inset" radius={22} style={styles.option}>
        <Globe size={22} color={colors.accent} />
        <View style={styles.text}>
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>Search the internet</Text>
          <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            When it can’t place a question, look it up on DuckDuckGo and Wikipedia and show what they say - marked as coming from an external source, since it isn’t Leaf Assistant itself answering. It goes online, only when you press go.
          </Text>
        </View>
        <Toggle
          value={searching}
          onValueChange={(on) => {
            haptics.step();
            useAssistantStore.getState().setAnswerAnything(on);
          }}
          trackColor={{ true: colors.accent }}
          thumbColor={searching ? colors.accentInk : colors.text}
        />
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  option: { padding: 18, flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  text: { flex: 1, gap: 4 },
  title: { fontSize: 16 },
  sub: { fontSize: 13, lineHeight: 18 },
});
