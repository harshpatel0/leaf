package expo.modules.appsmodule

import android.content.Context
import android.content.res.Configuration
import kotlin.math.roundToInt

/**
 * Settings -> UI scale. Leaf runs at a different screen density from the rest of the phone (like Android's own
 * "Display size", but for this app only), so every dp, sp and window size in the JS side scales together.
 * Read before anything draws, by MainApplication and MainActivity (see plugins/withLauncherWindow.js); written by the
 * app when the setting changes, and takes effect after a restart.
 */
object LeafScale {
  private const val PREFS = "leaf_ui"
  private const val KEY = "scale"

  fun read(context: Context): Float = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getFloat(KEY, 1f)

  fun write(context: Context, scale: Float) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putFloat(KEY, scale).apply()
  }

  /** `base` at the saved scale (itself when it is 1, or the saved value is nonsense). */
  fun wrap(base: Context): Context {
    val scale = read(base)
    if (scale == 1f || scale < 0.5f || scale > 2f) return base
    val config = Configuration(base.resources.configuration)
    config.densityDpi = (config.densityDpi * scale).roundToInt()
    return base.createConfigurationContext(config)
  }
}
