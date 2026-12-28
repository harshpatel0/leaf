const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

/**
 * The sandbox card packs' code runs in (androidx.javascriptengine) is for Android 8, and Leaf goes back to 7. Without this the
 * build stops at merging the manifests. CardPacksModule.kt only touches it on 8 and up.
 */
module.exports = (config) =>
  withAndroidManifest(config, (mod) => {
    AndroidConfig.Manifest.ensureToolsAvailable(mod.modResults);
    const uses = (mod.modResults.manifest['uses-sdk'] ??= [{ $: {} }]);
    uses[0].$['tools:overrideLibrary'] = 'androidx.javascriptengine';
    return mod;
  });
