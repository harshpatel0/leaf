import { absent, nothing, now } from './none';

export default absent({
  getCapabilities: now({ hasVibrator: false, hasAmplitudeControl: false, hasRichHaptics: false }), play: nothing, expand: nothing, stop: nothing,
});
