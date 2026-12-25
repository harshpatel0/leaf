#!/bin/sh
# A build of Leaf whose animations run SLOW times slower, for recording on an emulator that draws in software: it manages
# a few frames a second, so a clip is recorded slowly and sped up again (record.py). Never one to give anybody.
#
#   SLOW=6 tools/demo-phone/slow-build.sh <output.apk>      (JAVA_HOME and ANDROID_HOME set, android/ prebuilt)
set -e
cd "$(dirname "$0")/../.."
slow=src/slowTime.ts
layout=src/app/_layout.tsx
[ -e "$slow" ] && { echo "$slow is already there"; exit 1; }
kept=$(mktemp)
cp "$layout" "$kept"
trap 'cp "$kept" "$layout"; rm -f "$kept" "$slow"' EXIT INT TERM
cat > "$slow" <<TS
import { runOnUI } from 'react-native-reanimated';

const SLOW = ${SLOW:-6};
runOnUI(() => {
  'worklet';
  const ui = globalThis as unknown as Record<string, (arg?: unknown) => unknown>;
  const frame = ui.__nativeRequestAnimationFrame;
  const flush = ui.__flushAnimationFrame;
  const time = ui._getAnimationTimestamp;
  ui.__nativeRequestAnimationFrame = (then) => frame((at: number) => (then as (at: number) => void)(at / SLOW));
  ui.__flushAnimationFrame = (at) => flush((at as number) / SLOW);
  ui._getAnimationTimestamp = () => (time() as number) / SLOW;
})();
// The timers that go with the animations (a drawer has finished opening, a hold is long enough). Not the long ones.
const later = globalThis.setTimeout;
globalThis.setTimeout = ((then: () => void, wait = 0, ...rest: []) =>
  later(then, wait > 0 && wait < 5000 ? wait * SLOW : wait, ...rest)) as typeof setTimeout;
// And the clock, so a countdown on screen counts as fast as it should once the clip is sped up.
const clock = Date.now.bind(Date);
const from = clock();
Date.now = () => Math.round(from + (clock() - from) / SLOW);
TS
{ echo "import '@/slowTime';"; cat "$kept"; } > "$layout"
(cd android && nice ./gradlew assembleRelease -PreactNativeArchitectures=x86_64 --max-workers=6 --console=plain)
cp android/app/build/outputs/apk/release/*.apk "$1"
