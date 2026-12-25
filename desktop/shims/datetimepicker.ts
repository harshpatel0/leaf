import { pickTime, type Picking } from '../ui/parts/PickTime';

/** Android's date and time dialogs, as LeafDesk's own (ui/parts/PickTime.tsx). */
export const DateTimePickerAndroid = {
  open: (asked: Picking) => pickTime(asked),
  dismiss: async () => {
    pickTime(null);
    return true;
  },
};
export default () => null;
