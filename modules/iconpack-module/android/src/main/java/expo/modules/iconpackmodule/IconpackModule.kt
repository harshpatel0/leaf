package expo.modules.iconpackmodule

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Resources
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Drawable
import android.util.Xml
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.xmlpull.v1.XmlPullParser
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap

/**
 * Actions icon-pack apps register an activity for so they can be discovered by a
 * launcher. ADW's action is the de-facto standard most packs support for
 * compatibility; Nova's is a common secondary target.
 */
private val ICON_PACK_ACTIONS = listOf("org.adw.launcher.THEMES", "com.novalauncher.THEME")

private const val ICON_SIZE_PX = 192
private const val ICON_DIR = "canopy-iconpacks"

private data class IconPackEntry(val packageName: String, val label: String)

class IconpackModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val packageManager: PackageManager
    get() = context.packageManager

  /** packageName -> (ComponentKey -> drawableName), parsed once per icon pack per process. */
  private val appFilterCache = mutableMapOf<String, Map<String, String>>()

  /** packageName -> (app package -> drawableName): any of the app's activities the pack themes. */
  private val packageFallbackCache = mutableMapOf<String, Map<String, String>>()

  /** packageName -> the pack version (its update time) the caches here were read from. */
  private val cachedVersions = ConcurrentHashMap<String, Long>()

  /** packageName -> every icon (drawable name) the pack ships, for the icon browser. Read from several threads. */
  private val packIconNamesCache = ConcurrentHashMap<String, List<String>>()

  override fun definition() = ModuleDefinition {
    Name("IconpackModule")

    AsyncFunction("listIconPacks") {
      val previewDir = File(context.filesDir, "$ICON_DIR/_previews").apply { mkdirs() }
      discoverIconPacks().map { pack ->
        val preview = File(previewDir, "${pack.packageName}__${lastUpdate(pack.packageName)}.png")
        if (!preview.exists()) {
          try {
            writePng(packageManager.getApplicationIcon(pack.packageName), preview)
          } catch (e: Exception) {
            preview.delete()
          }
        }
        mapOf(
          "packageName" to pack.packageName,
          "name" to pack.label,
          "previewIconUri" to if (preview.exists()) "file://${preview.absolutePath}" else null,
          "iconCount" to getAppFilterMap(pack.packageName).size,
        )
      }
    }

    // Renders this pack's icon for every given app (that the pack covers) to disk
    // in one pass and returns packageName -> file:// URI. Already-rendered icons
    // are reused, so re-resolving after an app install only draws the new ones.
    AsyncFunction("resolveIcons") { iconPackPackage: String, apps: List<Map<String, Any?>> ->
      val map = getAppFilterMap(iconPackPackage)
      if (map.isEmpty()) return@AsyncFunction emptyMap<String, String>()

      val resources = try {
        packageManager.getResourcesForApplication(iconPackPackage)
      } catch (e: Exception) {
        return@AsyncFunction emptyMap<String, String>()
      }
      val dir = File(context.filesDir, "$ICON_DIR/$iconPackPackage/${lastUpdate(iconPackPackage)}").apply { mkdirs() }

      val result = mutableMapOf<String, String>()
      for (app in apps) {
        val packageName = app["packageName"] as? String ?: continue
        val drawableName = drawableFor(iconPackPackage, map, packageName, app["activityName"] as? String) ?: continue

        val file = File(dir, "${packageName}__$drawableName.png")
        if (!file.exists()) {
          val resId = resources.getIdentifier(drawableName, "drawable", iconPackPackage)
          if (resId == 0) continue
          try {
            writePng(resources.getDrawable(resId, null), file)
          } catch (e: Exception) {
            file.delete()
            continue
          }
        }
        result[packageName] = "file://${file.absolutePath}"
      }
      result
    }

    // How many of the given apps this pack has an icon for - cheap (no drawing), for "themes 82%".
    AsyncFunction("coverage") { iconPackPackage: String, apps: List<Map<String, Any?>> ->
      val map = getAppFilterMap(iconPackPackage)
      if (map.isEmpty()) return@AsyncFunction emptyList<String>()
      apps.mapNotNull { app ->
        val packageName = app["packageName"] as? String ?: return@mapNotNull null
        if (drawableFor(iconPackPackage, map, packageName, app["activityName"] as? String) != null) packageName else null
      }
    }

    // Every icon the pack ships (not just the ones it maps to apps): the names of its drawables,
    // sorted. For the icon browser - render one with renderPackIcon.
    AsyncFunction("listPackIcons") { iconPackPackage: String ->
      packIconNames(iconPackPackage)
    }

    // Draws one of the pack's drawables to disk (reused when already drawn) and returns its
    // file:// URI, or null when the pack has no such drawable.
    AsyncFunction("renderPackIcon") { iconPackPackage: String, drawableName: String ->
      renderPackIcon(iconPackPackage, drawableName)
    }

    Function("clearCache") {
      appFilterCache.clear()
      packageFallbackCache.clear()
      packIconNamesCache.clear()
      File(context.filesDir, ICON_DIR).deleteRecursively()
    }
  }

  /** Requires the <queries> in this module's manifest on Android 11+, or packs are invisible. */
  private fun discoverIconPacks(): List<IconPackEntry> {
    val found = LinkedHashMap<String, IconPackEntry>()
    for (action in ICON_PACK_ACTIONS) {
      val resolved = packageManager.queryIntentActivities(Intent(action), PackageManager.GET_META_DATA)
      for (info in resolved) {
        val pkg = info.activityInfo.packageName
        if (!found.containsKey(pkg)) {
          val label = info.activityInfo.applicationInfo.loadLabel(packageManager).toString()
          found[pkg] = IconPackEntry(pkg, label)
        }
      }
    }
    return found.values.sortedBy { it.label.lowercase() }
  }

  /** Pack version in cache paths, so updating a pack re-renders its icons. */
  private fun lastUpdate(packageName: String): Long =
    try {
      packageManager.getPackageInfo(packageName, 0).lastUpdateTime
    } catch (e: Exception) {
      0L
    }

  /** The pack was updated (or reinstalled) while Leaf kept running: what was read from the old one is out of date. */
  private fun dropIfUpdated(iconPackPackage: String) {
    val version = lastUpdate(iconPackPackage)
    val before = cachedVersions.put(iconPackPackage, version)
    if (before == null || before == version) return
    appFilterCache.remove(iconPackPackage)
    packageFallbackCache.remove(iconPackPackage)
    packIconNamesCache.remove(iconPackPackage)
  }

  private fun getAppFilterMap(iconPackPackage: String): Map<String, String> {
    dropIfUpdated(iconPackPackage)
    appFilterCache[iconPackPackage]?.let { return it }

    val map = try {
      val resources = packageManager.getResourcesForApplication(iconPackPackage)
      openAppFilterParser(resources, iconPackPackage)?.let(::parseAppFilter) ?: emptyMap()
    } catch (e: Exception) {
      emptyMap()
    }

    appFilterCache[iconPackPackage] = map
    return map
  }

  /**
   * The pack's drawable for an app: its exact launch activity first, else any
   * activity of the same app the pack lists (apps rename their launch activity
   * across versions; packs lag behind).
   */
  private fun drawableFor(iconPackPackage: String, map: Map<String, String>, packageName: String, activityName: String?): String? {
    val activity = activityName ?: packageManager.getLaunchIntentForPackage(packageName)?.component?.className
    if (activity != null) map["$packageName/$activity"]?.let { return it }
    val fallback = packageFallbackCache.getOrPut(iconPackPackage) {
      val byPackage = mutableMapOf<String, String>()
      for ((key, drawable) in map) byPackage.putIfAbsent(key.substringBefore('/'), drawable)
      byPackage
    }
    return fallback[packageName]
  }

  /**
   * The pack's icons: what its appfilter maps to apps, plus everything its drawable.xml lists (the
   * usual index of the whole set). Only names that really are drawables in the pack.
   */
  private fun packIconNames(iconPackPackage: String): List<String> {
    dropIfUpdated(iconPackPackage)
    packIconNamesCache[iconPackPackage]?.let { return it }

    val names = sortedSetOf<String>()
    names.addAll(getAppFilterMap(iconPackPackage).values)
    val resources = try {
      packageManager.getResourcesForApplication(iconPackPackage)
    } catch (e: Exception) {
      return emptyList()
    }
    try {
      val xmlId = resources.getIdentifier("drawable", "xml", iconPackPackage)
      if (xmlId != 0) {
        val parser = resources.getXml(xmlId)
        var eventType = parser.eventType
        while (eventType != XmlPullParser.END_DOCUMENT) {
          if (eventType == XmlPullParser.START_TAG && parser.name == "item") {
            parser.getAttributeValue(null, "drawable")?.let { names.add(it) }
          }
          eventType = parser.next()
        }
      }
    } catch (e: Exception) {
      // An unreadable index: the appfilter's icons still count.
    }

    val existing = names.filter { resources.getIdentifier(it, "drawable", iconPackPackage) != 0 }
    packIconNamesCache[iconPackPackage] = existing
    return existing
  }

  private fun renderPackIcon(iconPackPackage: String, drawableName: String): String? {
    val resources = try {
      packageManager.getResourcesForApplication(iconPackPackage)
    } catch (e: Exception) {
      return null
    }
    val dir = File(context.filesDir, "$ICON_DIR/$iconPackPackage/${lastUpdate(iconPackPackage)}/_browse").apply { mkdirs() }
    val file = File(dir, "${drawableName.replace(Regex("[^A-Za-z0-9_.-]"), "_")}.png")
    if (!file.exists()) {
      val resId = resources.getIdentifier(drawableName, "drawable", iconPackPackage)
      if (resId == 0) return null
      // Drawn to a temp file and renamed, so two asks for the same icon never read a half-written PNG.
      val temp = File(dir, "${file.name}.${Thread.currentThread().id}.tmp")
      try {
        writePng(resources.getDrawable(resId, null), temp)
        if (!temp.renameTo(file)) return null
      } catch (e: Exception) {
        temp.delete()
        return null
      }
    }
    return "file://${file.absolutePath}"
  }

  /** appfilter.xml commonly ships as an xml resource, occasionally as a raw resource. */
  private fun openAppFilterParser(resources: Resources, iconPackPackage: String): XmlPullParser? {
    val xmlId = resources.getIdentifier("appfilter", "xml", iconPackPackage)
    if (xmlId != 0) return resources.getXml(xmlId)

    val rawId = resources.getIdentifier("appfilter", "raw", iconPackPackage)
    if (rawId != 0) {
      // Raw resources stay plain text, which getXml (compiled XML only) can't read.
      val bytes = resources.openRawResource(rawId).use { it.readBytes() }
      return Xml.newPullParser().apply { setInput(bytes.inputStream(), null) }
    }

    return null
  }

  private fun parseAppFilter(parser: XmlPullParser): Map<String, String> {
    val map = mutableMapOf<String, String>()
    var eventType = parser.eventType
    while (eventType != XmlPullParser.END_DOCUMENT) {
      if (eventType == XmlPullParser.START_TAG && parser.name == "item") {
        val component = parser.getAttributeValue(null, "component")
        val drawable = parser.getAttributeValue(null, "drawable")
        if (component != null && drawable != null) {
          componentKey(component)?.let { key -> map[key] = drawable }
        }
      }
      eventType = parser.next()
    }
    return map
  }

  /** "ComponentInfo{pkg/cls}" (appfilter's format) -> "pkg/cls" (our lookup key). */
  private fun componentKey(componentInfo: String): String? {
    val inner = componentInfo.removePrefix("ComponentInfo{").removeSuffix("}")
    return if (inner == componentInfo) null else inner
  }

  private fun writePng(drawable: Drawable, target: File) {
    val bitmap = Bitmap.createBitmap(ICON_SIZE_PX, ICON_SIZE_PX, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    drawable.setBounds(0, 0, ICON_SIZE_PX, ICON_SIZE_PX)
    drawable.draw(canvas)
    FileOutputStream(target).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    bitmap.recycle()
  }
}
