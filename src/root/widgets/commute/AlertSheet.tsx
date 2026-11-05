import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { create } from 'zustand';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { alertDates, fetchAlertDetail, type AlertBlock, type ServiceAlert } from '@/root/widgets/commute/alerts';
import { Sheet } from '@/ui/Sheet';

const useOpenAlert = create<{ alert: ServiceAlert | null; now: number; open: boolean }>()(() => ({ alert: null, now: 0, open: false }));

/** Shows a service alert's own page in a sheet (the card's alert rows call this). */
export const openCommuteAlert = (alert: ServiceAlert, now: number) => useOpenAlert.setState({ alert, now, open: true });

/** Mounted once, in the root layout. */
export function CommuteAlertSheet() {
  const { alert, now, open } = useOpenAlert();
  return (
    <Sheet visible={open} onClose={() => useOpenAlert.setState({ open: false })}>
      {/* Keyed so each alert starts with a clean load. Kept through the closing animation. */}
      {alert ? <AlertBody key={alert.url} alert={alert} now={now} /> : null}
    </Sheet>
  );
}

function AlertBody({ alert, now }: { alert: ServiceAlert; now: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [blocks, setBlocks] = useState<AlertBlock[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetchAlertDetail(alert.url).then(
      (b) => live && setBlocks(b),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [alert.url]);

  return (
    <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16 }}>
      <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 17 }}>{alert.title}</Text>
      <Text style={{ color: colors.textFaint, fontFamily: fonts.medium, fontSize: 12, marginTop: 4 }}>{[alertDates(alert, now), alert.services].filter(Boolean).join(' · ')}</Text>
      <View style={{ marginTop: 14 }}>
        {blocks?.map((b, i) => (
          <Text
            key={i}
            style={{
              color: b.kind === 'text' ? colors.textMuted : colors.text,
              fontFamily: b.kind === 'text' || b.kind === 'bullet' ? fonts.medium : fonts.semibold,
              fontSize: b.kind === 'heading' ? 16 : 14,
              lineHeight: 19,
              marginTop: b.kind === 'bullet' ? 2 : b.kind === 'heading' ? 16 : 10,
              paddingLeft: b.kind === 'bullet' ? 12 : 0,
            }}>
            {b.kind === 'bullet' ? `• ${b.text}` : b.text}
          </Text>
        ))}
        {!blocks && !failed ? <ActivityIndicator color={colors.accent} style={{ marginTop: 16 }} /> : null}
        {failed ? <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 13 }}>Couldn’t load the details.</Text> : null}
      </View>
      <Text style={{ color: colors.textFaint, fontFamily: fonts.medium, fontSize: 12, marginTop: 20 }}>
        For further information or assistance, visit the{' '}
        <Text style={{ color: colors.accent, fontFamily: fonts.semibold }} onPress={() => void Linking.openURL(alert.url)}>
          official announcement
        </Text>
        .
      </Text>
    </ScrollView>
  );
}
