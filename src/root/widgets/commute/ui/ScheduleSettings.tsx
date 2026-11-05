import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Text } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Chip, ChipRow, SettingRow, SmallButton } from '@/root/settingsParts';
import { clockLabel, DAY_NAMES, DEFAULT_WINDOW, daysOf, emptySchedule, type CommuteSchedule, type DayWindow } from '@/root/widgets/commute/schedule';
import { type CommuteData } from '@/root/widgets/commute/store';
import { styles } from '@/root/widgets/commute/ui/styles';

/** The system clock for a time of day: a real picker, not a list of hours. */
function pickClock(current: number, onPick: (minutes: number) => void) {
  const start = new Date();
  start.setHours(Math.floor(current / 60), current % 60, 0, 0);
  DateTimePickerAndroid.open({
    value: start,
    mode: 'time',
    is24Hour: false,
    onValueChange: (_event, date) => onPick(date.getHours() * 60 + date.getMinutes()),
  });
}

/**
 * This card's own week: which days it wakes (starts checking Transperth) and sleeps (stops, no polling, no live notification),
 * and at what times. On, it replaces Settings' idle sleep and wake-up time for this card - it only runs the days you need to go
 * somewhere. Turning the card on or off by hand sticks until the next wake or sleep time.
 */
export function ScheduleSettings({ data, update }: { data: CommuteData; update: (patch: Record<string, unknown>) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const schedule: CommuteSchedule = data.schedule ?? emptySchedule();
  const days = daysOf(schedule);
  const save = (patch: Partial<CommuteSchedule>) => update({ schedule: { ...schedule, days, ...patch }, scheduleEdge: undefined });
  const setDay = (i: number, window: DayWindow | null) => save({ days: days.map((d, at) => (at === i ? window : d)) });
  const setWeekdays = () => save({ days: days.map((_, i) => (i >= 1 && i <= 5 ? (days[i] ?? DEFAULT_WINDOW) : null)) });
  // Monday's window, copied to the other days that are on.
  const monday = days[1];
  const labelStyle = [styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }];
  return (
    <>
      <SettingRow label="Wake and sleep by itself">
        <SmallButton selected={schedule.enabled} onPress={() => save({ enabled: !schedule.enabled })}>
          <Text style={[styles.buttonLabel, { color: schedule.enabled ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{schedule.enabled ? 'On' : 'Off'}</Text>
        </SmallButton>
      </SettingRow>
      {schedule.enabled ? (
        <>
          <ChipRow label="Quick set">
            <Chip label="Weekdays" onPress={setWeekdays} />
            <Chip label="Every day" onPress={() => save({ days: days.map((d) => d ?? DEFAULT_WINDOW) })} />
            <Chip label="Clear" onPress={() => save({ days: days.map(() => null) })} />
            {monday ? <Chip label="Copy Monday to all" onPress={() => save({ days: days.map((d) => (d ? { ...monday } : d)) })} /> : null}
          </ChipRow>
          {days.map((window, i) => (
            <SettingRow key={DAY_NAMES[i]} label={DAY_NAMES[i]}>
              {window ? (
                <>
                  <SmallButton onPress={() => pickClock(window.wake, (wake) => setDay(i, { wake, sleep: Math.max(window.sleep, wake + 15) }))}>
                    <Text style={labelStyle}>{clockLabel(window.wake)}</Text>
                  </SmallButton>
                  <Text style={[styles.buttonLabel, { color: colors.textFaint, fontFamily: fonts.regular }]}>to</Text>
                  <SmallButton onPress={() => pickClock(window.sleep, (sleep) => setDay(i, { wake: Math.min(window.wake, sleep - 15), sleep }))}>
                    <Text style={labelStyle}>{clockLabel(window.sleep)}</Text>
                  </SmallButton>
                </>
              ) : null}
              <SmallButton selected={!!window} onPress={() => setDay(i, window ? null : (monday ?? DEFAULT_WINDOW))}>
                <Text style={[styles.buttonLabel, { color: window ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{window ? 'On' : 'Off'}</Text>
              </SmallButton>
            </SettingRow>
          ))}
        </>
      ) : null}
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        {schedule.enabled
          ? 'On a day that is on, this card wakes at the first time (and starts asking Transperth) and sleeps at the second (it stops, with no polling or live notification). A day that is off stays asleep. This replaces Settings\u2019 idle sleep and wake-up time for this card. Turn the card on or off yourself and it stays that way until the next wake or sleep time.'
          : 'Turn this on to give this card its own week: wake it only on the days you need to go somewhere. Off, Settings\u2019 idle sleep and wake-up time apply as for other cards.'}
      </Text>
    </>
  );
}
