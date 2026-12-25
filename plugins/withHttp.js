const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

/**
 * Lets Leaf make plain http requests, which release builds otherwise block outright. Android can only be told names here, not
 * ranges of addresses, so it's all or nothing: which addresses may really use http is decided in src/external/address.ts.
 */
module.exports = function withHttp(config) {
  return withAndroidManifest(config, (mod) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults).$['android:usesCleartextTraffic'] = 'true';
    return mod;
  });
};
