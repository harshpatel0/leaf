import { Minus, Plus } from 'lucide-react-native';
import { Text } from 'react-native';
import { useServiceKey } from '@/data/connectionsStore';
import { type RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Chip, ChipRow, ConnectionsRow, SettingRow, SmallButton, TextSetting } from '@/root/settingsParts';
import { DEFAULT_LEAVE, stopTitle, useCommuteStore, type CommuteData, type LeaveAlert } from '@/root/widgets/commute/store';
import { TRAVEL_MODES } from '@/root/widgets/commute/travel';
import { DAY_LETTERS } from '@/root/widgets/commute/ui/shared';
import { styles } from '@/root/widgets/commute/ui/styles';

export function LeaveSettings({ card, data, update }: { card: RootCard; data: CommuteData; update: (patch: Record<string, unknown>) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const stops = data.stops ?? [];
  const alert: LeaveAlert = { ...DEFAULT_LEAVE, stopId: stops[0]?.id ?? '', ...(data.leave ?? {}) };
  const travel = useCommuteStore((state) => state.travel[card.id]);
  const orsKey = useServiceKey('openrouteservice');
  const set = (patch: Partial<LeaveAlert>) => update({ leave: { ...alert, ...patch } });

  return (
    <>
      <SettingRow label="Leave alert">
        <SmallButton selected={alert.enabled} onPress={() => set({ enabled: !alert.enabled })}>
          <Text style={[styles.buttonLabel, { color: alert.enabled ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
            {alert.enabled ? 'On' : 'Off'}
          </Text>
        </SmallButton>
      </SettingRow>
      {alert.enabled ? (
        <>
          <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            A live notification counting down to when to leave, for the next train (or bus) you can make. Travel time is routed with OpenRouteService, or estimated from distance without a key.
          </Text>
          <ChipRow label="For">
            {stops.map((s) => (
              <Chip key={s.id} label={stopTitle(s)} selected={alert.stopId === s.id} onPress={() => set({ stopId: s.id })} />
            ))}
          </ChipRow>
          <TextSetting label="From" value={alert.from} placeholder="Home address" onSave={(from) => set({ from })} />
          <ChipRow label="By">
            {TRAVEL_MODES.map((m) => (
              <Chip key={m.key} label={m.label} selected={alert.mode === m.key} onPress={() => set({ mode: m.key })} />
            ))}
          </ChipRow>
          <SettingRow label={`Spare time · ${alert.bufferMin} min`}>
            <SmallButton onPress={() => set({ bufferMin: Math.max(0, alert.bufferMin - 1) })}>
              <Minus size={16} color={colors.text} />
            </SmallButton>
            <SmallButton onPress={() => set({ bufferMin: Math.min(30, alert.bufferMin + 1) })}>
              <Plus size={16} color={colors.text} />
            </SmallButton>
          </SettingRow>
          <ChipRow label="Days">
            {DAY_LETTERS.map((letter, i) => {
              const on = alert.days[i] === '1';
              return (
                <Chip
                  key={i}
                  label={letter}
                  selected={on}
                  onPress={() => set({ days: alert.days.slice(0, i) + (on ? '0' : '1') + alert.days.slice(i + 1) })}
                />
              );
            })}
          </ChipRow>
          <TextSetting label="From time" value={alert.start} placeholder="07:00" onSave={(start) => set({ start })} width={90} />
          <TextSetting label="Until" value={alert.end} placeholder="09:00" onSave={(end) => set({ end })} width={90} />
          <ConnectionsRow services={['openrouteservice']} />
          <Text style={[styles.hint, { color: travel?.error ? colors.danger : colors.textFaint, fontFamily: fonts.regular }]}>
            {travel?.error
              ? travel.error
              : travel?.seconds != null
                ? `${travel.estimated ? 'About' : 'Route:'} ${Math.round(travel.seconds / 60)} min to get there${travel.estimated ? ' (estimated from distance)' : ''}`
                : orsKey
                  ? 'Travel time is checked when the alert starts.'
                  : 'Estimated from distance. Add a free OpenRouteService key for real routes.'}
          </Text>
        </>
      ) : null}
    </>
  );
}

// ------------------------------------------------------------------ small parts

/** A text setting saved on blur / done. */
// ------------------------------------------------------------------ pinned / summary
