import * as Clipboard from 'expo-clipboard';
import { Ban, Copy, Heart, Shuffle, Share2, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SmallButton } from '@/root/settingsParts';
import { useNoCache } from '@/root/widgets/noCache';
import type { WidgetBodyProps, WidgetDefinition } from '@/root/types';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/**
 * No as a Service - a random, graceful way to say no.
 * https://github.com/hotheadhacker/no-as-a-service (MIT). Be kind to it:
 * one request per tap, nothing in the background.
 */
const NAAS_URL = 'https://naas.isalman.dev/no';
const TIMEOUT_MS = 10_000;

interface NoData {
  /** The no showing now. */
  reason?: string;
  /** Nos worth keeping. */
  saved?: string[];
}

/** A fresh no (also used by the command line). */
export async function fetchNo(): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(NAAS_URL, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(response.status === 429 ? 'Too many nos - give it a minute' : `HTTP ${response.status}`);
    const body = (await response.json()) as { reason?: string };
    if (!body.reason) throw new Error('No no came back');
    const reason = body.reason.trim();
    useNoCache.getState().add(reason);
    return reason;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * No: a fresh, polite (or not) way to turn something down, on tap. Copy it
 * or share it straight into a chat; keep the good ones.
 */
function NoBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as NoData;
  const saved = data.saved ?? [];
  const colors = useColors();
  const fonts = useFontFamily();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const updateRef = useRef(update);
  useEffect(() => {
    updateRef.current = update;
  });

  const another = async () => {
    setLoading(true);
    setError(null);
    try {
      const reason = await fetchNo();
      updateRef.current({ reason });
      haptics.tick();
    } catch (e) {
      setError(e instanceof Error && e.name !== 'AbortError' ? e.message : 'Couldn’t reach No-as-a-Service');
    } finally {
      setLoading(false);
    }
  };

  // A brand-new card starts with one.
  const hasReason = !!data.reason;
  useEffect(() => {
    if (!hasReason) void another();
    // Once, when there's nothing to show.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reason = data.reason;
  const isSaved = !!reason && saved.includes(reason);
  const open = expanded || fullscreen;

  return (
    <View style={styles.gap}>
      {header}
      <View style={styles.quote}>
        {/* Collapsed, it's just the no itself; the badge and buttons come with opening it. */}
        {open ? (
          <Surface material="accent" radius={10} style={styles.badge}>
            <Text style={[styles.badgeText, { color: colors.accentInk, fontFamily: fonts.heavy }]}>NO.</Text>
          </Surface>
        ) : null}
        {reason ? (
          <Text style={[fullscreen ? styles.reasonLarge : styles.reason, { color: colors.text, fontFamily: fonts.semibold }]}>{reason}</Text>
        ) : loading ? (
          <ActivityIndicator size="small" color={colors.textMuted} style={styles.loading} />
        ) : null}
      </View>
      {error ? <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null}

      {open ? (
      <View style={styles.actions}>
        <SmallButton selected onPress={() => void another()} disabled={loading}>
          <View style={styles.buttonRow}>
            {loading ? <ActivityIndicator size="small" color={colors.accentInk} /> : <Shuffle size={15} color={colors.accentInk} />}
            <Text style={[styles.buttonText, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Another</Text>
          </View>
        </SmallButton>
        <SmallButton
          disabled={!reason}
          onPress={() => {
            if (!reason) return;
            void Clipboard.setStringAsync(reason);
            haptics.tick();
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          <View style={styles.buttonRow}>
            <Copy size={15} color={colors.text} />
            <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.medium }]}>{copied ? 'Copied' : 'Copy'}</Text>
          </View>
        </SmallButton>
        <SmallButton disabled={!reason} onPress={() => reason && void Share.share({ message: reason }).catch(() => {})}>
          <Share2 size={15} color={colors.text} />
        </SmallButton>
        <SmallButton
          disabled={!reason}
          selected={isSaved}
          onPress={() => {
            if (!reason) return;
            haptics.tick();
            update({ saved: isSaved ? saved.filter((s) => s !== reason) : [reason, ...saved] });
          }}
        >
          <Heart size={15} color={isSaved ? colors.accentInk : colors.text} fill={isSaved ? colors.accentInk : 'transparent'} />
        </SmallButton>
      </View>
      ) : null}

      {open && saved.length > 0 ? (
        <View style={styles.saved}>
          <Text style={[styles.savedTitle, { color: colors.textFaint, fontFamily: fonts.bold }]}>{`SAVED NOS · ${saved.length}`}</Text>
          {saved.map((s) => (
            <View key={s} style={[styles.savedRow, { borderTopColor: colors.border }]}>
              <Pressable
                style={styles.savedText}
                onPress={() => {
                  void Clipboard.setStringAsync(s);
                  haptics.tick();
                }}
              >
                <Text style={[styles.note, { color: colors.text, fontFamily: fonts.regular }]}>{s}</Text>
              </Pressable>
              <Pressable hitSlop={8} onPress={() => update({ saved: saved.filter((x) => x !== s) })}>
                <X size={15} color={colors.textFaint} />
              </Pressable>
            </View>
          ))}
          <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>Tap a saved no to copy it.</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Pinned: the current no; tap for another. */
function NoPinned({ card, update }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const data = card.data as NoData;
  const colors = useColors();
  const fonts = useFontFamily();
  const [loading, setLoading] = useState(false);
  const slim = useUiStore((state) => state.slimPinned);
  return (
    <Surface radius={slim ? 14 : 18} style={[styles.pinned, slim && styles.pinnedSlim]}>
      <Pressable
        style={styles.pinnedMain}
        onPress={() => {
          if (loading) return;
          setLoading(true);
          fetchNo()
            .then((reason) => {
              update({ reason });
              haptics.tick();
            })
            // Keeps the last no; the card itself shows why.
            .catch(() => {})
            .finally(() => setLoading(false));
        }}
      >
        <Surface material="accent" radius={7} style={styles.pinnedBadge}>
          <Text style={[styles.pinnedBadgeText, { color: colors.accentInk, fontFamily: fonts.heavy }]}>NO.</Text>
        </Surface>
        <Text style={[styles.pinnedText, slim && styles.pinnedTextSlim, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={slim ? 1 : 2}>
          {data.reason ?? 'Tap for a no'}
        </Text>
        {loading ? <ActivityIndicator size="small" color={colors.textMuted} /> : <Shuffle size={15} color={colors.textFaint} />}
      </Pressable>
    </Surface>
  );
}

export const noWidget: WidgetDefinition = {
  type: 'no',
  name: 'No',
  Icon: Ban,
  title: () => 'No as a Service',
  Body: NoBody,
  Pinned: NoPinned,
  summary: (card: RootCard) => (card.data as NoData).reason ?? 'A fresh way to say no',
};

const styles = StyleSheet.create({
  gap: {
    gap: 12,
  },
  quote: {
    gap: 10,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 22,
    letterSpacing: 1,
  },
  reason: {
    fontSize: 18,
    lineHeight: 25,
  },
  reasonLarge: {
    fontSize: 26,
    lineHeight: 35,
  },
  loading: {
    alignSelf: 'flex-start',
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
  },
  hint: {
    fontSize: 11,
    paddingTop: 4,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  buttonText: {
    fontSize: 13,
  },
  saved: {
    gap: 2,
  },
  savedTitle: {
    fontSize: 10,
    letterSpacing: 0.8,
    paddingBottom: 4,
  },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  savedText: {
    flex: 1,
  },
  pinned: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginHorizontal: 4,
  },
  // Settings → Slim pinned cards: one line.
  pinnedSlim: {
    paddingVertical: 7,
  },
  pinnedTextSlim: {
    fontSize: 12,
  },
  pinnedMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pinnedBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  pinnedBadgeText: {
    fontSize: 12,
  },
  pinnedText: {
    flex: 1,
    fontSize: 13,
  },
});
