const { withAndroidManifest, withAndroidStyles, AndroidConfig } = require('expo/config-plugins');

/**
 * Makes MainActivity behave like a home screen:
 * - the window is transparent and shows the system wallpaper behind it, so the
 *   Light/Dark themes can tint the user's wallpaper instead of painting over it;
 * - singleInstance + stateNotNeeded: there is only ever one Leaf window.
 *   singleTask wasn't enough — Android keeps a home app in its own "home"
 *   task, and anything that opened Leaf the ordinary way (a notification tap,
 *   a restart, another app) got a second full copy in a normal task: every
 *   tap handled twice, twice the memory, everything slower.
 */
function withLauncherWindow(config) {
  config = withAndroidStyles(config, (mod) => {
    const appTheme = AndroidConfig.Styles.getAppThemeGroup();
    const setItem = (name, value) => {
      mod.modResults = AndroidConfig.Styles.assignStylesValue(mod.modResults, {
        add: true,
        parent: appTheme,
        name,
        value,
      });
    };
    setItem('android:windowShowWallpaper', 'true');
    setItem('android:windowBackground', '@android:color/transparent');
    setItem('android:windowIsTranslucent', 'false');
    return mod;
  });

  config = withAndroidManifest(config, (mod) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    activity.$['android:launchMode'] = 'singleInstance';
    activity.$['android:stateNotNeeded'] = 'true';
    activity.$['android:clearTaskOnLaunch'] = 'true';
    activity.$['android:resizeableActivity'] = 'true';
    return mod;
  });

  return config;
}

module.exports = withLauncherWindow;
