package expo.modules.shortcutsmodule

import android.content.Context
import android.content.pm.LauncherApps
import android.content.pm.ShortcutInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import android.os.Process
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream

private const val ICON_DIR = "canopy-shortcut-icons"
private const val ICON_SIZE_PX = 96

/**
 * Dynamic (recent chats…), manifest, pinned - and cached: conversation
 * shortcuts (a chat in Instagram, WhatsApp) are often only cached.
 */
private val MATCH_FLAGS: Int =
  LauncherApps.ShortcutQuery.FLAG_MATCH_DYNAMIC or
    LauncherApps.ShortcutQuery.FLAG_MATCH_MANIFEST or
    LauncherApps.ShortcutQuery.FLAG_MATCH_PINNED or
    (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) LauncherApps.ShortcutQuery.FLAG_MATCH_CACHED else 0)

class ShortcutsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val launcherApps: LauncherApps
    get() = context.getSystemService(Context.LAUNCHER_APPS_SERVICE) as LauncherApps

  override fun definition() = ModuleDefinition {
    Name("ShortcutsModule")

    AsyncFunction("hasShortcutHostPermission") {
      hasHostPermission()
    }

    // Shortcut icons are rendered once to PNG files (like app icons) and passed
    // as file:// URIs; null when the app gives none (fall back to the app icon).
    AsyncFunction("getShortcuts") { packageName: String ->
      if (!hasHostPermission()) return@AsyncFunction emptyList<Map<String, Any?>>()

      val query = LauncherApps.ShortcutQuery().apply {
        setPackage(packageName)
        setQueryFlags(
          MATCH_FLAGS,
        )
      }

      val shortcuts = try {
        launcherApps.getShortcuts(query, Process.myUserHandle()) ?: emptyList()
      } catch (e: SecurityException) {
        emptyList()
      }

      shortcuts
        .filter { it.isEnabled }
        .sortedBy { it.rank }
        .map(::shortcutToMap)
    }

    // Every app's shortcuts at once - for search. Only the default home app may
    // read them; icons render once and are cached on disk like app icons.
    AsyncFunction("getAllShortcuts") {
      if (!hasHostPermission()) return@AsyncFunction emptyList<Map<String, Any?>>()
      val query = LauncherApps.ShortcutQuery().apply {
        setQueryFlags(
          MATCH_FLAGS,
        )
      }
      val shortcuts = try {
        launcherApps.getShortcuts(query, Process.myUserHandle()) ?: emptyList()
      } catch (e: Exception) {
        emptyList()
      }
      shortcuts
        .filter { it.isEnabled }
        .sortedWith(compareBy({ it.`package` }, { it.rank }))
        .map(::shortcutToMap)
    }

    // The shortcuts Leaf keeps as tiles, pinned with Android like any launcher does for
    // home-screen shortcuts: the app then keeps them valid (a chat stays a chat) even
    // after it drops them from its recent list. Replaces this package's pinned set.
    AsyncFunction("setPinnedShortcuts") { packageName: String, shortcutIds: List<String> ->
      if (!hasHostPermission()) return@AsyncFunction false
      try {
        launcherApps.pinShortcuts(packageName, shortcutIds, Process.myUserHandle())
        true
      } catch (e: Exception) {
        false
      }
    }

    AsyncFunction("launchShortcut") { packageName: String, shortcutId: String ->
      try {
        launcherApps.startShortcut(packageName, shortcutId, null, null, Process.myUserHandle())
        true
      } catch (e: Exception) {
        false
      }
    }
  }

  private fun hasHostPermission(): Boolean =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1 && launcherApps.hasShortcutHostPermission()

  private fun iconUri(shortcut: ShortcutInfo): String? {
    val dir = File(context.filesDir, ICON_DIR).apply { mkdirs() }
    val safeId = shortcut.id.hashCode().toUInt()
    val file = File(dir, "${shortcut.`package`}__${safeId}__${shortcut.lastChangedTimestamp}.png")
    if (!file.exists()) {
      try {
        val density = context.resources.displayMetrics.densityDpi
        val drawable = launcherApps.getShortcutIconDrawable(shortcut, density) ?: return null
        val bitmap = Bitmap.createBitmap(ICON_SIZE_PX, ICON_SIZE_PX, Bitmap.Config.ARGB_8888)
        drawable.setBounds(0, 0, ICON_SIZE_PX, ICON_SIZE_PX)
        drawable.draw(Canvas(bitmap))
        // Drop older renders of this shortcut.
        dir.listFiles()?.forEach { if (it.name.startsWith("${shortcut.`package`}__${safeId}__")) it.delete() }
        FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bitmap.recycle()
      } catch (e: Exception) {
        file.delete()
        return null
      }
    }
    // Keep a copy that survives the app changing the shortcut (the render above gets deleted then).
    try {
      val last = lastGoodFile(shortcut)
      if (!last.exists() || last.lastModified() < file.lastModified()) file.copyTo(last, overwrite = true)
    } catch (e: Exception) {
    }
    return "file://${file.absolutePath}"
  }

  /** Not prefixed with package__id__, so the old-render cleanup above never touches it. */
  private fun lastGoodFile(shortcut: ShortcutInfo): File =
    File(File(context.filesDir, ICON_DIR).apply { mkdirs() }, "last__${shortcut.`package`}__${shortcut.id.hashCode().toUInt()}.png")

  private fun cachedIconUri(shortcut: ShortcutInfo): String? =
    lastGoodFile(shortcut).takeIf { it.exists() }?.let { "file://${it.absolutePath}" }

  private fun shortcutToMap(shortcut: ShortcutInfo): Map<String, Any?> = mapOf(
    "id" to shortcut.id,
    "packageName" to shortcut.`package`,
    "shortLabel" to (shortcut.shortLabel?.toString() ?: ""),
    "longLabel" to (shortcut.longLabel?.toString() ?: shortcut.shortLabel?.toString() ?: ""),
    "disabledMessage" to shortcut.disabledMessage?.toString(),
    "isEnabled" to shortcut.isEnabled,
    "icon" to iconUri(shortcut),
    "cachedIcon" to cachedIconUri(shortcut),
  )
}
