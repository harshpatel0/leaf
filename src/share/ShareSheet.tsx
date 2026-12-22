import { Image } from 'expo-image';
import { Inbox, Popcorn, StickyNote, SquareCheck } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { serviceKey } from '@/data/connectionsStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { imageUrl, type TitleHit } from '@/root/widgets/popcorn/tmdb';
import { guessTitle, splitShared } from '@/share/detect';
import { activeCards, saveToNotes, saveToPocket, saveToPopcorn, saveToTodo } from '@/share/save';
import { finishShare } from '@/native/apps';
import { Sheet, SHEET_OPEN_MS } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { createStyles } from '@/ui/styles';

/**
 * Save to Leaf, in its own transparent window over the app you shared from (see ShareRoot): what you shared from another app, with a place to put it - the Pocket (the default: sort it later), Notes, Tasks, or (when it looks like a
 * film or a show) Popcorn's watchlist. The guess is one TMDB search, made only when it is worth it.
 */
export function ShareSheet({ text }: { text: string }) {
  const [open, setOpen] = useState(true);
  // Slide the sheet away first, then close the transparent window under it.
  const close = () => {
    setOpen(false);
    setTimeout(finishShare, SHEET_OPEN_MS + 40);
  };
  return (
    <Sheet visible={open} onClose={close} title="Save to Leaf">
      <ShareBody text={text} onDone={close} />
    </Sheet>
  );
}

function ShareBody({ text, onDone }: { text: string; onDone: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const shared = useMemo(() => splitShared(text), [text]);
  const [apiKey] = useState(() => serviceKey('tmdb'));
  const [hit, setHit] = useState<TitleHit | null>(null);
  const [looking, setLooking] = useState(() => apiKey !== null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Notes or Tasks, once there is more than a new card to choose between: which card it goes into.
  const [picking, setPicking] = useState<'notes' | 'todo' | null>(null);

  useEffect(() => {
    let alive = true;
    guessTitle(shared, apiKey).then((found) => {
      if (!alive) return;
      setHit(found);
      setLooking(false);
    });
    return () => {
      alive = false;
    };
  }, [shared, apiKey]);

  const finish = () => {
    haptics.success();
    onDone();
  };

  const save = (type: 'notes' | 'todo', id: string | null) => {
    if (type === 'notes') saveToNotes(text, id);
    else saveToTodo(text, id);
    finish();
  };
  // A card of that kind already on: ask which (or a new one). None yet: a new one, no question.
  const choose = (type: 'notes' | 'todo') => {
    if (activeCards(type).length === 0) save(type, null);
    else setPicking(type);
  };

  if (picking) {
    const noun = picking === 'notes' ? 'Notes' : 'Todo';
    return (
      <View style={styles.body}>
        <Text style={[styles.pickHint, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          {picking === 'notes' ? 'Add it as a new page in:' : 'Add it as a task in:'}
        </Text>
        {activeCards(picking).map((card) => (
          <PressableSurface key={card.id} material="inset" radius={18} style={styles.pick} onPress={() => save(picking, card.id)}>
            <Text numberOfLines={1} style={[styles.btnLabel, { color: colors.text, fontFamily: fonts.bold }]}>{card.label}</Text>
          </PressableSurface>
        ))}
        <PressableSurface material="inset" radius={18} style={styles.pick} onPress={() => save(picking, null)}>
          <Text style={[styles.btnLabel, { color: colors.accent, fontFamily: fonts.bold }]}>New {noun} card</Text>
        </PressableSurface>
        <PressableSurface material="inset" radius={18} style={styles.pick} onPress={() => setPicking(null)}>
          <Text style={[styles.btnLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Back</Text>
        </PressableSurface>
      </View>
    );
  }

  const poster = hit ? imageUrl(hit.poster, 'w154') : null;
  const kind = hit?.type === 'tv' ? 'TV show' : 'movie';

  return (
    <View style={styles.body}>
      <Surface material="inset" radius={18} style={styles.preview}>
        <Text numberOfLines={4} style={[styles.previewText, { color: colors.text, fontFamily: fonts.regular }]}>
          {text}
        </Text>
      </Surface>

      {looking ? (
        <View style={styles.looking}>
          <ActivityIndicator size="small" color={colors.textFaint} />
          <Text style={[styles.lookingText, { color: colors.textFaint, fontFamily: fonts.regular }]}>Checking if it’s a movie or show…</Text>
        </View>
      ) : null}

      {hit ? (
        <Surface material="accent" radius={22} style={styles.guess}>
          <View style={styles.guessRow}>
            {poster ? <Image source={{ uri: poster }} style={styles.poster} contentFit="cover" /> : null}
            <View style={styles.guessText}>
              <Text style={[styles.guessTitle, { color: colors.accentInk, fontFamily: fonts.bold }]}>
                We think this is a {kind}
              </Text>
              <Text numberOfLines={2} style={[styles.guessName, { color: colors.accentInk, fontFamily: fonts.medium }]}>
                {hit.name}
                {hit.year ? ` (${hit.year})` : ''}
              </Text>
            </View>
          </View>
          <PressableSurface
            material="inset"
            radius={16}
            style={styles.guessBtn}
            onPress={() => {
              if (busy) return;
              setBusy(true);
              setError(null);
              saveToPopcorn(hit).then(finish, () => {
                setBusy(false);
                setError('Couldn’t reach TMDB. Try again, or save it as a note.');
              });
            }}
          >
            <Popcorn size={18} color={colors.text} />
            <Text style={[styles.btnLabel, { color: colors.text, fontFamily: fonts.bold }]}>{busy ? 'Saving…' : 'Save to Popcorn watchlist'}</Text>
          </PressableSurface>
        </Surface>
      ) : null}

      {error ? <Text style={[styles.error, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null}

      <PressableSurface
        material="accent"
        radius={18}
        style={styles.choice}
        onPress={() => {
          saveToPocket(text);
          finish();
        }}
      >
        <Inbox size={20} color={colors.accentInk} />
        <Text style={[styles.btnLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>Save to Pocket</Text>
      </PressableSurface>

      <View style={styles.row}>
        <PressableSurface
          material="inset"
          radius={18}
          style={styles.choice}
          onPress={() => choose('notes')}
        >
          <StickyNote size={20} color={colors.accent} />
          <Text style={[styles.btnLabel, { color: colors.text, fontFamily: fonts.bold }]}>Note</Text>
        </PressableSurface>
        <PressableSurface
          material="inset"
          radius={18}
          style={styles.choice}
          onPress={() => choose('todo')}
        >
          <SquareCheck size={20} color={colors.accent} />
          <Text style={[styles.btnLabel, { color: colors.text, fontFamily: fonts.bold }]}>Task</Text>
        </PressableSurface>
      </View>
    </View>
  );
}

const styles = createStyles({
  body: { paddingHorizontal: 18, paddingTop: 4, gap: 12 },
  preview: { padding: 14 },
  previewText: { fontSize: 15, lineHeight: 21 },
  looking: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  lookingText: { fontSize: 13 },
  guess: { padding: 14, gap: 12 },
  guessRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  poster: { width: 46, height: 69, borderRadius: 8 },
  guessText: { flex: 1, gap: 2 },
  guessTitle: { fontSize: 16 },
  guessName: { fontSize: 14 },
  guessBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44 },
  error: { fontSize: 13, paddingHorizontal: 4 },
  row: { flexDirection: 'row', gap: 12 },
  choice: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52 },
  pickHint: { fontSize: 14, paddingHorizontal: 4 },
  pick: { height: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  btnLabel: { fontSize: 15 },
});
