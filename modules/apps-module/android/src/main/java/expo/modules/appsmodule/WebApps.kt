package expo.modules.appsmodule

import android.app.Activity
import android.content.Context
import android.content.pm.LauncherApps
import android.content.pm.ShortcutInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import android.os.Bundle
import android.os.Process
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

private const val PREFS = "leaf_web_apps"
private const val KEY_LIST = "list"
private const val ICON_DIR = "canopy-web-icons"
private const val ICON_SIZE_PX = 192

/**
 * Web apps (PWAs) and anything else another app asks to put on the home screen.
 *
 * When a browser installs a site as an app it either installs a real package (a Chrome "WebAPK" - that one is
 * an ordinary app and shows up in the app list by itself) or asks the home screen to pin a shortcut
 * (ShortcutManager.requestPinShortcut: Firefox, Edge, Samsung Internet, and Chrome without Play services).
 * Android sends that request to the default launcher's CONFIRM_PIN_SHORTCUT activity - PinShortcutActivity
 * below. Leaf accepts it, keeps the shortcut here, and JS lists it like an installed app.
 *
 * Kept natively (not in JS) because the request can arrive while Leaf's JS isn't running.
 */
internal object WebApps {
  /** Set by AppsModule while it's alive: tells JS the list changed. */
  @Volatile var onChange: (() -> Unit)? = null

  data class Entry(val packageName: String, val shortcutId: String, val label: String, val iconPath: String?, val addedAt: Long)

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  @Synchronized fun list(context: Context): List<Entry> {
    val raw = prefs(context).getString(KEY_LIST, null) ?: return emptyList()
    return try {
      val array = JSONArray(raw)
      (0 until array.length()).map { i ->
        val o = array.getJSONObject(i)
        Entry(
          o.getString("packageName"),
          o.getString("shortcutId"),
          o.optString("label"),
          o.optString("iconPath").ifEmpty { null },
          o.optLong("addedAt"),
        )
      }
    } catch (e: Exception) {
      emptyList()
    }
  }

  @Synchronized private fun save(context: Context, entries: List<Entry>) {
    val array = JSONArray()
    entries.forEach {
      array.put(
        JSONObject()
          .put("packageName", it.packageName)
          .put("shortcutId", it.shortcutId)
          .put("label", it.label)
          .put("iconPath", it.iconPath ?: "")
          .put("addedAt", it.addedAt),
      )
    }
    prefs(context).edit().putString(KEY_LIST, array.toString()).apply()
  }

  @Synchronized fun add(context: Context, shortcut: ShortcutInfo) {
    val label = (shortcut.shortLabel ?: shortcut.longLabel)?.toString().orEmpty().ifEmpty { shortcut.`package` }
    val icon = renderIcon(context, shortcut)
    val rest = list(context).filterNot { it.packageName == shortcut.`package` && it.shortcutId == shortcut.id }
    save(context, rest + Entry(shortcut.`package`, shortcut.id, label, icon?.absolutePath, System.currentTimeMillis()))
    onChange?.invoke()
  }

  @Synchronized fun remove(context: Context, packageName: String, shortcutId: String) {
    val all = list(context)
    val gone = all.filter { it.packageName == packageName && it.shortcutId == shortcutId }
    if (gone.isEmpty()) return
    gone.forEach { e -> e.iconPath?.let { File(it).delete() } }
    save(context, all - gone.toSet())
    onChange?.invoke()
  }

  /**
   * The list, minus any the browser has since taken away (the site was removed in the browser, or the
   * browser was uninstalled). Only pruned when Leaf is the home app - otherwise Android won't say.
   */
  fun current(context: Context): List<Entry> {
    val all = list(context)
    if (all.isEmpty() || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return all
    val launcherApps = context.getSystemService(Context.LAUNCHER_APPS_SERVICE) as LauncherApps
    if (!launcherApps.hasShortcutHostPermission()) return all
    val alive = mutableSetOf<String>()
    var answered = true
    all.map { it.packageName }.distinct().forEach { pkg ->
      try {
        val query = LauncherApps.ShortcutQuery().apply {
          setPackage(pkg)
          setShortcutIds(all.filter { it.packageName == pkg }.map { it.shortcutId })
          setQueryFlags(LauncherApps.ShortcutQuery.FLAG_MATCH_PINNED)
        }
        launcherApps.getShortcuts(query, Process.myUserHandle())?.forEach { if (it.isEnabled) alive += "$pkg/${it.id}" }
      } catch (e: IllegalStateException) {
        // The user is locked (or the service is busy): don't throw anything away on a non-answer.
        answered = false
      } catch (e: Exception) {
        // Package gone: its shortcuts are gone too.
      }
    }
    if (!answered) return all
    val dead = all.filter { "${it.packageName}/${it.shortcutId}" !in alive }
    if (dead.isEmpty()) return all
    synchronized(this) {
      dead.forEach { e -> e.iconPath?.let { File(it).delete() } }
      save(context, list(context).filterNot { e -> dead.any { it.packageName == e.packageName && it.shortcutId == e.shortcutId } })
    }
    return all - dead.toSet()
  }

  private fun renderIcon(context: Context, shortcut: ShortcutInfo): File? {
    val launcherApps = context.getSystemService(Context.LAUNCHER_APPS_SERVICE) as LauncherApps
    val dir = File(context.filesDir, ICON_DIR).apply { mkdirs() }
    // The time is in the name so a re-added site gets a new uri (expo-image caches by uri).
    val file = File(dir, "${shortcut.`package`}__${shortcut.id.hashCode().toUInt()}__${System.currentTimeMillis()}.png")
    return try {
      val density = context.resources.displayMetrics.densityDpi
      val drawable = launcherApps.getShortcutIconDrawable(shortcut, density)
        ?: context.packageManager.getApplicationIcon(shortcut.`package`)
      val bitmap = Bitmap.createBitmap(ICON_SIZE_PX, ICON_SIZE_PX, Bitmap.Config.ARGB_8888)
      drawable.setBounds(0, 0, ICON_SIZE_PX, ICON_SIZE_PX)
      drawable.draw(Canvas(bitmap))
      FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
      bitmap.recycle()
      file
    } catch (e: Exception) {
      file.delete()
      null
    }
  }
}

/**
 * Android's "add this to the home screen?" request (CONFIRM_PIN_SHORTCUT), sent to the default launcher.
 * The browser has already asked the user ("Install app?"), so Leaf just accepts and says so - no window
 * of its own. Widget pin requests aren't supported yet: declining sends the app back to its own fallback.
 */
class PinShortcutActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) handle()
    } catch (e: Exception) {
    }
    finish()
    @Suppress("DEPRECATION")
    overridePendingTransition(0, 0)
  }

  private fun handle() {
    val launcherApps = getSystemService(Context.LAUNCHER_APPS_SERVICE) as LauncherApps
    val request = launcherApps.getPinItemRequest(intent) ?: return
    if (request.requestType != LauncherApps.PinItemRequest.REQUEST_TYPE_SHORTCUT || !request.isValid) return
    val shortcut = request.shortcutInfo ?: return
    if (!request.accept()) return
    WebApps.add(applicationContext, shortcut)
    val label = (shortcut.shortLabel ?: shortcut.longLabel)?.toString().orEmpty()
    Toast.makeText(applicationContext, if (label.isEmpty()) "Added to Leaf" else "Added $label to Leaf", Toast.LENGTH_SHORT).show()
  }
}
