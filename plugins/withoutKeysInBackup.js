const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Keeps the access keys of remote cards (expo-secure-store) out of Android's own backup and phone-to-phone transfer: they're
 * encrypted with a key that never leaves the phone, so a copy couldn't be opened anyway. expo-secure-store's own rules aren't
 * used (`configureAndroidBackup: false` in app.json) because they back up shared preferences only, and Leaf's setup isn't there.
 */
const LEAVE_OUT = ['SecureStore', 'SecureStore.xml'].map((file) => `    <exclude domain="sharedpref" path="${file}"/>`).join('\n');
const FILES = {
  leaf_backup_rules: `<full-backup-content>\n${LEAVE_OUT}\n</full-backup-content>`,
  leaf_data_extraction_rules: `<data-extraction-rules>\n  <cloud-backup>\n${LEAVE_OUT}\n  </cloud-backup>\n  <device-transfer>\n${LEAVE_OUT}\n  </device-transfer>\n</data-extraction-rules>`,
};

module.exports = function withoutKeysInBackup(config) {
  config = withAndroidManifest(config, (mod) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults).$;
    app['android:fullBackupContent'] = '@xml/leaf_backup_rules';
    app['android:dataExtractionRules'] = '@xml/leaf_data_extraction_rules';
    return mod;
  });
  return withDangerousMod(config, [
    'android',
    (mod) => {
      const folder = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      fs.mkdirSync(folder, { recursive: true });
      for (const [name, rules] of Object.entries(FILES)) fs.writeFileSync(path.join(folder, `${name}.xml`), `<?xml version="1.0" encoding="utf-8"?>\n${rules}\n`);
      return mod;
    },
  ]);
};
