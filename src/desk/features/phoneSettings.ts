import { AppState } from 'react-native';
import { ActivityAction, startActivityAsync } from 'expo-intent-launcher';

import { answering, type DeskFeature } from '@/desk/feature';
import { AskError } from '@/external/question';

const SCREENS = {
  about: ActivityAction.DEVICE_INFO_SETTINGS,
  developer: ActivityAction.APPLICATION_DEVELOPMENT_SETTINGS,
};

/** Shows you the way to a setting on the phone, asked from the computer. It changes nothing: that's for you to do. */
export const phoneSettings: DeskFeature = {
  hear: {
    ask: answering({
      setting: ({ which }) => {
        if (!Object.hasOwn(SCREENS, which)) throw new AskError('Update Leaf or LeafDesk');
        if (AppState.currentState !== 'active') throw new AskError('Unlock your phone and go to its home screen first');
        // It's done only once you come back from it.
        startActivityAsync(SCREENS[which]).catch(() => {});
        return true;
      },
    }),
  },
};
