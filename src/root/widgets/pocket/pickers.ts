import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

/** The system date picker, starting on `start`: `onPick` gets the start of the day chosen. */
export function pickDate(start: number, onPick: (day: number) => void): void {
  DateTimePickerAndroid.open({
    value: new Date(start),
    mode: 'date',
    onValueChange: (_event, date) => onPick(new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()),
  });
}

/** The system date picker, then the time picker: `onPick` gets the moment chosen. */
export function pickDateTime(start: number, onPick: (at: number) => void): void {
  const from = new Date(start);
  DateTimePickerAndroid.open({
    value: from,
    mode: 'date',
    onValueChange: (_event, date) => {
      const withDate = new Date(date);
      withDate.setHours(from.getHours(), from.getMinutes(), 0, 0);
      // Then the time of day.
      setTimeout(
        () =>
          DateTimePickerAndroid.open({
            value: withDate,
            mode: 'time',
            onValueChange: (_e, time) => {
              const picked = new Date(withDate);
              picked.setHours(time.getHours(), time.getMinutes(), 0, 0);
              onPick(picked.getTime());
            },
          }),
        0,
      );
    },
  });
}
