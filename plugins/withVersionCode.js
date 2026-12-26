/**
 * Android's own version number, worked out from `version` so there's nothing to remember: 2.0.1 is 20001. Android refuses one that's
 * lower than what's installed. Each part of a version can go up to 99.
 */
const versionCode = (version) => {
  const parts = /^(\d{1,4})\.(\d{1,2})\.(\d{1,2})$/.exec(version ?? '');
  if (!parts) throw new Error(`"${version}" isn't a version Leaf can use: it needs three numbers, and the last two go up to 99`);
  const [major, minor, patch] = parts.slice(1).map(Number);
  return major * 10_000 + minor * 100 + patch;
};

module.exports = function withVersionCode(config) {
  return { ...config, android: { ...config.android, versionCode: versionCode(config.version) } };
};
module.exports.versionCode = versionCode;
