// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*", "**/dist/**"],
  },
  {
    // react-hooks/immutability can't see that reanimated compiles .onStart/.onUpdate/etc
    // callbacks into worklets, where mutating a SharedValue's `.value` is the correct,
    // required pattern (not a React render-purity violation). This codebase leans on
    // reanimated for the pager and drag-and-drop, so this rule is a constant false positive.
    rules: {
      "react-hooks/immutability": "off",
      // Flags the standard "reset then fetch" pattern (e.g. clear derived state when an id
      // prop changes, before kicking off the async lookup for the new id) as if it were an
      // accidental cascading update. That pattern is correct and used throughout the native
      // icon/shortcut hooks (useLineArtIcon, useResolvedAppIcon, useAppShortcuts, useIconPacks).
      "react-hooks/set-state-in-effect": "off",
      // Flags ref reads/writes inside gesture callbacks (.onStart/.onEnd/.onFinalize) and
      // setTimeout bodies as if they ran during render, because they're lexically inside a
      // useMemo(() => Gesture.Pan()..., []) builder chain. They run on gesture/timer events,
      // not render — this is the "latest ref" pattern, used deliberately for the Tiles
      // swipe-to-collapse/peek-all gesture and similar.
      "react-hooks/refs": "off",
    },
  },
]);
