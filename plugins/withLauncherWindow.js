const { withAndroidManifest, withAndroidStyles, withMainActivity, withMainApplication, AndroidConfig } = require('expo/config-plugins');

/**
 * Makes MainActivity behave like a home screen:
 * - the window is transparent and shows the system wallpaper behind it, so the
 *   Light/Dark themes can tint the user's wallpaper instead of painting over it;
 * - singleInstance + stateNotNeeded: there is only ever one Leaf window.
 *   singleTask wasn't enough - Android keeps a home app in its own "home"
 *   task, and anything that opened Leaf the ordinary way (a notification tap,
 *   a restart, another app) got a second full copy in a normal task: every
 *   tap handled twice, twice the memory, everything slower.
 * - excludeFromRecents: a launcher isn't something you switch back to from Recents.
 * - one live window at a time: even with singleInstance, Android will not reuse
 *   a "home"-type window for an ordinary launch (or the other way round), so after
 *   an install's "Open" and then Home there were briefly two MainActivity
 *   instances at once. Each new window now closes any older one.
 */
/**
 * "Save to Leaf" in other apps' share sheets: ShareActivity (apps-module) is a small transparent window of its own,
 * so the sheet opens over the app you shared from and you never leave it. It is declared here, not in the module's
 * manifest, because its theme (LeafShareTheme, below) lives in the app's styles.
 */
function declareShareActivity(manifest, main) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  const name = 'expo.modules.appsmodule.ShareActivity';
  app.activity = (app.activity ?? []).filter((a) => a.$['android:name'] !== name);
  app.activity.push({
    $: {
      'android:name': name,
      'android:exported': 'true',
      'android:theme': '@style/LeafShareTheme',
      'android:excludeFromRecents': 'true',
      'android:taskAffinity': '',
      'android:launchMode': 'standard',
      'android:label': 'Leaf',
      'android:configChanges': main.$['android:configChanges'],
      'android:windowSoftInputMode': main.$['android:windowSoftInputMode'] ?? 'adjustResize',
    },
    'intent-filter': [
      {
        action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:mimeType': 'text/plain' } }],
      },
    ],
  });
}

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

    // The Save to Leaf window: see declareShareActivity.
    const styles = mod.modResults.resources.style ?? (mod.modResults.resources.style = []);
    if (!styles.some((st) => st.$.name === 'LeafShareTheme')) {
      const item = (itemName, value) => ({ $: { name: itemName }, _: value });
      styles.push({
        $: { name: 'LeafShareTheme', parent: 'Theme.AppCompat.DayNight.NoActionBar' },
        item: [
          item('android:windowIsTranslucent', 'true'),
          item('android:windowBackground', '@android:color/transparent'),
          item('android:windowShowWallpaper', 'false'),
          item('android:backgroundDimEnabled', 'false'),
          item('android:windowNoTitle', 'true'),
          item('android:statusBarColor', '@android:color/transparent'),
          item('android:navigationBarColor', '@android:color/transparent'),
          item('android:windowAnimationStyle', '@null'),
        ],
      });
    }
    return mod;
  });

  config = withAndroidManifest(config, (mod) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    activity.$['android:launchMode'] = 'singleInstance';
    activity.$['android:stateNotNeeded'] = 'true';
    activity.$['android:clearTaskOnLaunch'] = 'true';
    activity.$['android:resizeableActivity'] = 'true';
    activity.$['android:excludeFromRecents'] = 'true';
    declareShareActivity(mod.modResults, activity);
    return mod;
  });

  config = withMainActivity(config, (mod) => {
    const marker = '// leaf-one-window';
    let source = mod.modResults.contents;
    if (source.includes(marker)) return mod;

    if (mod.modResults.language !== 'kt') {
      throw new Error('withLauncherWindow: MainActivity is expected to be Kotlin');
    }

    if (!source.includes('import java.lang.ref.WeakReference')) {
      source = source.replace('import android.os.Bundle', 'import android.os.Bundle\nimport java.lang.ref.WeakReference');
    }

    // Right after super.onCreate: this window is the live one; an older one goes.
    source = source.replace(
      'super.onCreate(null)\n  }',
      `super.onCreate(null)
    ${marker}
    // Only one Leaf window is ever alive. Android won't reuse a home-type window for an ordinary launch
    // (or the reverse), so the installer's Open followed by Home made two - the older one closes.
    val older = current?.get()
    current = WeakReference(this)
    if (older != null && older !== this && !older.isFinishing) older.finishAndRemoveTask()
  }

  override fun onDestroy() {
    if (current?.get() === this) current = null
    super.onDestroy()
  }

  private companion object {
    var current: WeakReference<MainActivity>? = null
  }`,
    );

    if (!source.includes(marker)) {
      throw new Error('withLauncherWindow: could not find MainActivity.onCreate to patch');
    }
    mod.modResults.contents = source;
    return mod;
  });

  // Settings -> UI scale: Leaf draws at its own density, chosen before anything is created (see LeafScale in apps-module).
  const scaleMarker = '// leaf-ui-scale';
  const scaled = (source, anchor) => {
    if (source.includes(scaleMarker)) return source;
    if (!source.includes(anchor)) throw new Error(`withLauncherWindow: could not find ${anchor} to patch`);
    return source.replace(
      anchor,
      `${scaleMarker}
  override fun attachBaseContext(base: android.content.Context) {
    super.attachBaseContext(expo.modules.appsmodule.LeafScale.wrap(base))
  }

  ${anchor}`,
    );
  };
  config = withMainActivity(config, (mod) => {
    mod.modResults.contents = scaled(mod.modResults.contents, 'override fun onCreate(');
    return mod;
  });
  config = withMainApplication(config, (mod) => {
    mod.modResults.contents = scaled(mod.modResults.contents, 'override fun onCreate()');
    return mod;
  });

  return config;
}

module.exports = withLauncherWindow;
