const { withAndroidManifest, withAndroidStyles, AndroidConfig } = require('expo/config-plugins');

/**
 * Makes MainActivity behave like a home screen:
 * - the window is transparent and shows the system wallpaper behind it, so the
 *   Light/Dark themes can tint the user's wallpaper instead of painting over it;
 * - singleTask + stateNotNeeded so pressing Home returns to the one existing
 *   instance instead of stacking new ones.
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
    activity.$['android:launchMode'] = 'singleTask';
    activity.$['android:stateNotNeeded'] = 'true';
    activity.$['android:clearTaskOnLaunch'] = 'true';
    activity.$['android:resizeableActivity'] = 'true';
    return mod;
  });

  return config;
}

module.exports = withLauncherWindow;
