package expo.modules.appsmodule

import android.Manifest
import android.app.ActivityOptions
import android.app.KeyguardManager
import android.app.WallpaperManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.LauncherActivityInfo
import android.content.pm.LauncherApps
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.Process
import android.os.UserHandle
import android.provider.Settings
import android.view.WindowManager
import androidx.core.content.ContextCompat
import androidx.core.os.bundleOf
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

/** Rendered icon edge length. Tiles top out around 56dp, so 192px covers xxxhdpi. */
private const val ICON_SIZE_PX = 192
private const val ICON_DIR = "canopy-icons"
private const val WALLPAPER_DIR = "canopy-wallpaper"
/** Longest edge of the exported wallpaper - plenty for a blurred full-screen background. */
private const val WALLPAPER_MAX_EDGE = 1600

/**
 * The launcher's app source of truth. Icons are rendered once to PNG files on
 * disk and handed to JS as `file://` URIs, so the JS side never holds base64
 * blobs - keeps the persisted app list tiny and startup fast, and lets
 * expo-image memory/disk-cache them like any other image.
 */
class AppsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val launcherApps: LauncherApps
    get() = context.getSystemService(Context.LAUNCHER_APPS_SERVICE) as LauncherApps

  private var packageCallback: LauncherApps.Callback? = null

  override fun definition() = ModuleDefinition {
    Name("AppsModule")

    // Run at the display's highest refresh rate (120 Hz where available).
    // Android keeps apps at 60 unless they ask; re-asked each time Leaf comes
    // to the front, since the window can be recreated.
    OnActivityEntersForeground { requestMaxRefreshRate() }

    Events("onPackagesChanged", "onWebAppsChanged")


    OnCreate {
      val callback = object : LauncherApps.Callback() {
        override fun onPackageAdded(packageName: String, user: UserHandle) = emit(packageName, "added")
        override fun onPackageRemoved(packageName: String, user: UserHandle) = emit(packageName, "removed")
        override fun onPackageChanged(packageName: String, user: UserHandle) = emit(packageName, "changed")
        override fun onPackagesAvailable(packageNames: Array<out String>, user: UserHandle, replacing: Boolean) =
          packageNames.forEach { emit(it, "added") }
        override fun onPackagesUnavailable(packageNames: Array<out String>, user: UserHandle, replacing: Boolean) =
          packageNames.forEach { emit(it, "removed") }
      }
      launcherApps.registerCallback(callback, Handler(Looper.getMainLooper()))
      packageCallback = callback
      WebApps.onChange = { sendEvent("onWebAppsChanged", bundleOf()) }
    }

    OnDestroy {
      WebApps.onChange = null
      packageCallback?.let { launcherApps.unregisterCallback(it) }
      packageCallback = null
    }

    // Every launchable activity for the current user, label-sorted. Renders any
    // icon not yet on disk, so only the very first call (or an app update) pays for it.
    AsyncFunction("getApps") {
      val activities = launcherApps.getActivityList(null, Process.myUserHandle())
      val iconDir = File(context.filesDir, ICON_DIR).apply { mkdirs() }
      val liveIconFiles = mutableSetOf<String>()

      val apps = activities.map { activity ->
        val iconFile = iconFileFor(iconDir, activity)
        liveIconFiles += iconFile.name
        if (!iconFile.exists()) renderIcon(activity, iconFile)

        val appInfo = activity.applicationInfo
        mapOf(
          "packageName" to activity.componentName.packageName,
          "activityName" to activity.componentName.className,
          "label" to activity.label.toString(),
          "iconUri" to if (iconFile.exists()) "file://${iconFile.absolutePath}" else null,
          "isSystem" to ((appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0),
          "firstInstallTime" to activity.firstInstallTime.toDouble(),
          "category" to categoryOf(appInfo),
        )
      }

      // Drop icons for uninstalled/updated apps so the cache doesn't grow forever.
      iconDir.listFiles()?.forEach { if (it.name !in liveIconFiles) it.delete() }

      apps.sortedBy { (it["label"] as String).lowercase() }
    }

    // Web apps (PWAs) a browser added to the home screen, minus any it has since taken away. See WebApps.kt.
    AsyncFunction("getWebApps") {
      WebApps.current(context).map {
        mapOf(
          "packageName" to it.packageName,
          "shortcutId" to it.shortcutId,
          "label" to it.label,
          "iconUri" to it.iconPath?.takeIf { path -> File(path).exists() }?.let { path -> "file://$path" },
          "addedAt" to it.addedAt.toDouble(),
        )
      }
    }

    // Takes a web app off Leaf. JS then unpins the shortcut with Android (see shortcutTiles.ts).
    Function("removeWebApp") { packageName: String, shortcutId: String ->
      WebApps.remove(context, packageName, shortcutId)
    }

    // Whether the system will currently draw cross-window blur (off in battery
    // saver, with "reduce transparency", or on devices that can't afford it).
    Function("isWallpaperBlurSupported") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@Function false
      context.getSystemService(WindowManager::class.java)?.isCrossWindowBlurEnabled == true
    }

    // Material You: the system's wallpaper-derived tonal palettes (Android 12+).
    // Keys like "accent1_200" / "neutral1_900"; null on older Android.
    Function("getSystemColors") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@Function null
      val out = HashMap<String, String>()
      for (group in listOf("accent1", "accent2", "neutral1", "neutral2")) {
        for (tone in listOf(50, 100, 200, 300, 400, 600, 700, 800, 900)) {
          val id = context.resources.getIdentifier("system_${group}_$tone", "color", "android")
          if (id != 0) out["${group}_$tone"] = String.format("#%06X", 0xFFFFFF and context.resources.getColor(id, null))
        }
      }
      out
    }

    // Dominant colour of a picture: shrink it, then average the pixels weighted
    // by how colourful they are, so a grey sky doesn't beat a red sunset.
    AsyncFunction("getImageSeed") { uri: String ->
      val path = Uri.parse(uri).path ?: return@AsyncFunction null
      val opts = android.graphics.BitmapFactory.Options().apply { inSampleSize = 16 }
      val bmp = android.graphics.BitmapFactory.decodeFile(path, opts) ?: return@AsyncFunction null
      var r = 0.0; var g = 0.0; var b = 0.0; var w = 0.0
      val hsv = FloatArray(3)
      for (y in 0 until bmp.height) for (x in 0 until bmp.width) {
        val c = bmp.getPixel(x, y)
        android.graphics.Color.colorToHSV(c, hsv)
        val weight = (hsv[1] * hsv[2]).toDouble() + 0.01
        r += android.graphics.Color.red(c) * weight
        g += android.graphics.Color.green(c) * weight
        b += android.graphics.Color.blue(c) * weight
        w += weight
      }
      bmp.recycle()
      String.format("#%02X%02X%02X", (r / w).toInt(), (g / w).toInt(), (b / w).toInt())
    }

    // The colour an icon is, as you'd name it: its strongest hue, not an average of them all (which
    // turns a four-colour logo to mud). Greys only when there's next to no colour in it.
    AsyncFunction("getIconColor") { uri: String ->
      val opts = android.graphics.BitmapFactory.Options().apply { inSampleSize = 4 }
      val bmp = context.contentResolver.openInputStream(Uri.parse(uri))?.use {
        android.graphics.BitmapFactory.decodeStream(it, null, opts)
      } ?: return@AsyncFunction null
      val hues = 24
      // Weight, red, green, blue per hue; the last row is the greys.
      val sums = Array(hues + 1) { DoubleArray(4) }
      val hsv = FloatArray(3)
      var opaque = 0
      var colourful = 0
      for (y in 0 until bmp.height) for (x in 0 until bmp.width) {
        val c = bmp.getPixel(x, y)
        if (android.graphics.Color.alpha(c) < 160) continue
        opaque++
        android.graphics.Color.colorToHSV(c, hsv)
        val hasHue = hsv[1] >= 0.25f && hsv[2] >= 0.2f
        if (hasHue) colourful++
        val row = sums[if (hasHue) (hsv[0] / 360f * hues).toInt() % hues else hues]
        val weight = if (hasHue) (hsv[1] * hsv[2]).toDouble() else 1.0
        row[0] += weight
        row[1] += android.graphics.Color.red(c) * weight
        row[2] += android.graphics.Color.green(c) * weight
        row[3] += android.graphics.Color.blue(c) * weight
      }
      bmp.recycle()
      if (opaque == 0) return@AsyncFunction null
      // A hue on the line between two rows counts in both: each is judged with its neighbours.
      val around = { hue: Int -> listOf(sums[(hue + hues - 1) % hues], sums[hue], sums[(hue + 1) % hues]) }
      val rows = if (colourful < opaque * 0.06) {
        listOf(sums[hues])
      } else {
        around((0 until hues).maxByOrNull { hue -> around(hue).sumOf { it[0] } } ?: 0)
      }
      val weight = rows.sumOf { it[0] }
      val channel = { i: Int -> (rows.sumOf { it[i] } / weight).toInt().coerceIn(0, 255) }
      String.format("#%02X%02X%02X", channel(1), channel(2), channel(3))
    }

    // Blurs the wallpaper behind Canopy using the compositor's window background
    // blur - no wallpaper pixels ever reach the app, so no storage/wallpaper
    // permission is needed. The window only turns translucent here (after the
    // splash), keeping the launch theme opaque. radiusPx 0 turns it off.
    AsyncFunction("setWallpaperBlur") { radiusPx: Int ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@AsyncFunction false
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      val supported = activity.getSystemService(WindowManager::class.java)?.isCrossWindowBlurEnabled == true
      activity.runOnUiThread {
        if (radiusPx > 0 && supported) activity.setTranslucent(true)
        activity.window.setBackgroundBlurRadius(if (supported) radiusPx else 0)
      }
      supported && radiusPx > 0
    }

    // Reading the system wallpaper needs All-files access on Android 11+
    // (READ_EXTERNAL_STORAGE before that). Canopy only asks when the user picks
    // "System wallpaper" as its background.
    // Whether the phone is locked (the lock screen is up) and whether the screen is on - for the connection log.
    Function("getDeviceState") {
      val keyguard = context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
      val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      mapOf("locked" to keyguard.isKeyguardLocked, "screenOn" to power.isInteractive)
    }

    Function("hasAllFilesAccess") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        Environment.isExternalStorageManager()
      } else {
        ContextCompat.checkSelfPermission(context, Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
      }
    }

    // Opens the system screen where the user can grant it. The result is read
    // back with hasAllFilesAccess when Canopy returns to the foreground.
    Function("requestAllFilesAccess") {
      val packageUri = Uri.parse("package:${context.packageName}")
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, packageUri)
      } else {
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri)
      }
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        context.startActivity(intent)
      } catch (e: Exception) {
        context.startActivity(
          Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
      }
    }

    // Copies the current system wallpaper to a JPEG in app storage so Canopy can
    // draw (and blur) it itself. Keyed by wallpaper id: unchanged wallpaper = no
    // work. Returns null if it can't be read (no access, or a live wallpaper).
    AsyncFunction("exportSystemWallpaper") {
      val manager = WallpaperManager.getInstance(context)
      val id = try {
        manager.getWallpaperId(WallpaperManager.FLAG_SYSTEM)
      } catch (e: Exception) {
        -1
      }
      val dir = File(context.filesDir, WALLPAPER_DIR).apply { mkdirs() }
      // With no id (some devices), one fixed name: a new name each time would delete the picture that is still on screen.
      val name = if (id >= 0) "system_$id.jpg" else "system_current.jpg"
      val target = File(dir, name)

      if (id < 0 || !target.exists()) {
        val drawable = try {
          manager.drawable
        } catch (e: Exception) {
          null
        } ?: return@AsyncFunction null
        val bitmap = drawableToBitmap(drawable) ?: return@AsyncFunction null
        // Written beside it and moved into place, so the file on screen is never half-written.
        val temp = File(dir, "$name.tmp")
        FileOutputStream(temp).use { bitmap.compress(Bitmap.CompressFormat.JPEG, 88, it) }
        bitmap.recycle()
        if (!temp.renameTo(target)) {
          temp.delete()
          return@AsyncFunction null
        }
      }
      dir.listFiles()?.forEach { if (it.name != name) it.delete() }

      mapOf("uri" to "file://${target.absolutePath}", "id" to id)
    }

    Function("launch") { packageName: String, activityName: String? ->
      val user = Process.myUserHandle()
      if (activityName != null) {
        launcherApps.startMainActivity(ComponentName(packageName, activityName), user, null, null)
        return@Function true
      }
      val intent = context.packageManager.getLaunchIntentForPackage(packageName) ?: return@Function false
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
      context.startActivity(intent)
      true
    }

    // Double tap to lock: the accessibility service Leaf needs for it, and the lock itself.
    Function("isLockAccessEnabled") {
      val name = ComponentName(context, LockScreenService::class.java)
      val enabled = Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
      enabled.split(':').any { it.equals(name.flattenToString(), true) || it.equals(name.flattenToShortString(), true) }
    }

    Function("openAccessibilitySettings") {
      val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        context.startActivity(intent)
      } catch (e: Exception) {
        // No settings screen to show.
      }
    }

    Function("lockScreen") {
      LockScreenService.lock()
    }

    // App Limiter (Digital Wellbeing): its accessibility service, the limits it holds, and the block screen's actions.
    Function("isWellbeingAccessEnabled") {
      val name = ComponentName(context, WellbeingService::class.java)
      val enabled = Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
      enabled.split(':').any { it.equals(name.flattenToString(), true) || it.equals(name.flattenToShortString(), true) }
    }

    Function("setWellbeingLimits") { json: String ->
      Wellbeing.setLimits(context, json)
    }

    // The Save to Leaf sheet is done: close its transparent window (the app that shared is underneath).
    Function("finishShare") {
      (appContext.currentActivity as? ShareActivity)?.finishQuietly()
    }

    // A block that couldn't open Leaf's screen by itself: the package, once, if it's fresh.
    Function("takePendingBlock") {
      Wellbeing.takePending(context, System.currentTimeMillis())
    }

    // Where the block screen stands for one app: today's use and when strict mode next lets it open.
    Function("wellbeingState") { packageName: String ->
      val limit = Wellbeing.limitFor(context, packageName)
      mapOf(
        "usedMs" to Wellbeing.usedTodayMs(context, packageName, System.currentTimeMillis()).toDouble(),
        "nextGrantAt" to Wellbeing.nextGrantAt(context, packageName).toDouble(),
        "strict" to (limit?.strict ?: false),
        "waitSeconds" to (limit?.waitSeconds ?: 15),
        "windowMinutes" to (limit?.windowMinutes ?: 2),
      )
    }

    // "Open for 2 minutes" / "Continue". False when strict mode isn't due yet.
    Function("wellbeingGrant") { packageName: String ->
      WellbeingService.grant(context, packageName)
    }

    // A real restart: Leaf's process ends and a fresh one starts, freeing everything (a JS
    // reload keeps the process, and whatever it was holding). The activity start is queued
    // before the process goes, so Android brings Leaf straight back up in a new one.
    Function("restartApp") {
      // As the home screen (the Home route), never the ordinary app-open route: that one
      // put a second copy of Leaf in a separate task.
      val intent = Intent(Intent.ACTION_MAIN)
        .addCategory(Intent.CATEGORY_HOME)
        .setPackage(context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      (appContext.currentActivity ?: context).startActivity(intent)
      Process.killProcess(Process.myPid())
    }

    // Leaf's own live notifications for running cards (see LiveUpdates).
    Function("postLiveUpdate") { tag: String, spec: Map<String, Any?> ->
      LiveUpdates.post(context, tag, spec)
    }

    // The stop alert's two quiet beeps: only on headphones; false when the sound would have come out of the speaker.
    Function("playStopBeeps") {
      StopBeeps.play(context)
    }

    Function("cancelLiveUpdate") { tag: String ->
      LiveUpdates.cancel(context, tag)
    }

    Function("cancelLiveUpdatesExcept") { keep: List<String> ->
      LiveUpdates.cancelAllExcept(context, keep)
    }

    // Sets a picture (a file:// URI) as the phone's wallpaper: "home", "lock" or "both".
    AsyncFunction("setWallpaper") { uri: String, which: String ->
      val path = Uri.parse(uri).path ?: return@AsyncFunction false
      val flags = when (which) {
        "home" -> WallpaperManager.FLAG_SYSTEM
        "lock" -> WallpaperManager.FLAG_LOCK
        else -> WallpaperManager.FLAG_SYSTEM or WallpaperManager.FLAG_LOCK
      }
      FileInputStream(File(path)).use { WallpaperManager.getInstance(context).setStream(it, null, true, flags) }
      true
    }

    // Like `launch`, but the app grows out of the tile at (x, y, w, h) - window
    // pixels - the scale-up launchers use.
    Function("launchFrom") { packageName: String, activityName: String?, x: Double, y: Double, w: Double, h: Double ->
      val user = Process.myUserHandle()
      val bounds = Rect(x.toInt(), y.toInt(), (x + w).toInt(), (y + h).toInt())
      val decor = appContext.currentActivity?.window?.decorView
      val options = decor?.let {
        ActivityOptions.makeScaleUpAnimation(it, bounds.left, bounds.top, bounds.width(), bounds.height()).toBundle()
      }
      if (activityName != null) {
        launcherApps.startMainActivity(ComponentName(packageName, activityName), user, bounds, options)
        return@Function true
      }
      val intent = context.packageManager.getLaunchIntentForPackage(packageName) ?: return@Function false
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
      intent.sourceBounds = bounds
      context.startActivity(intent, options)
      true
    }
  }

  private fun requestMaxRefreshRate() {
    val activity = appContext.currentActivity ?: return
    activity.runOnUiThread {
      val display = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        activity.display
      } else {
        @Suppress("DEPRECATION")
        activity.windowManager.defaultDisplay
      } ?: return@runOnUiThread
      val current = display.mode
      // Fastest mode at the same resolution (never trade resolution for speed).
      val best = display.supportedModes
        .filter { it.physicalWidth == current.physicalWidth && it.physicalHeight == current.physicalHeight }
        .maxByOrNull { it.refreshRate } ?: return@runOnUiThread
      val params = activity.window.attributes
      if (params.preferredDisplayModeId == best.modeId) return@runOnUiThread
      params.preferredDisplayModeId = best.modeId
      params.preferredRefreshRate = best.refreshRate
      activity.window.attributes = params
    }
  }

  private fun emit(packageName: String, change: String) {
    sendEvent("onPackagesChanged", bundleOf("packageName" to packageName, "change" to change))
  }

  /** Update time is in the name so an app update produces a new URI and busts expo-image's cache. */
  private fun iconFileFor(dir: File, activity: LauncherActivityInfo): File {
    val component = activity.componentName
    val updated = try {
      context.packageManager.getPackageInfo(component.packageName, 0).lastUpdateTime
    } catch (e: Exception) {
      0L
    }
    val safeName = "${component.packageName}__${component.className}".replace(Regex("[^A-Za-z0-9._]"), "_")
    return File(dir, "${safeName}__$updated.png")
  }

  /**
   * The category the app declares in its manifest (Android 8+), as a stable
   * string. Games also count via the legacy isGame flag. Null when undeclared.
   */
  @Suppress("DEPRECATION")
  private fun categoryOf(info: ApplicationInfo): String? {
    if ((info.flags and ApplicationInfo.FLAG_IS_GAME) != 0) return "game"
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return null
    return when (info.category) {
      ApplicationInfo.CATEGORY_GAME -> "game"
      ApplicationInfo.CATEGORY_AUDIO -> "audio"
      ApplicationInfo.CATEGORY_VIDEO -> "video"
      ApplicationInfo.CATEGORY_IMAGE -> "image"
      ApplicationInfo.CATEGORY_SOCIAL -> "social"
      ApplicationInfo.CATEGORY_NEWS -> "news"
      ApplicationInfo.CATEGORY_MAPS -> "maps"
      ApplicationInfo.CATEGORY_PRODUCTIVITY -> "productivity"
      else -> null
    }
  }

  /** The wallpaper as a bitmap no larger than WALLPAPER_MAX_EDGE on its long side. */
  private fun drawableToBitmap(drawable: Drawable): Bitmap? {
    val width = drawable.intrinsicWidth.takeIf { it > 0 } ?: return null
    val height = drawable.intrinsicHeight.takeIf { it > 0 } ?: return null
    val scale = minOf(1f, WALLPAPER_MAX_EDGE.toFloat() / maxOf(width, height))
    val outW = (width * scale).toInt().coerceAtLeast(1)
    val outH = (height * scale).toInt().coerceAtLeast(1)
    if (drawable is BitmapDrawable && drawable.bitmap != null) {
      return Bitmap.createScaledBitmap(drawable.bitmap, outW, outH, true)
    }
    val bitmap = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888)
    drawable.setBounds(0, 0, outW, outH)
    drawable.draw(Canvas(bitmap))
    return bitmap
  }

  private fun renderIcon(activity: LauncherActivityInfo, target: File) {
    try {
      val drawable = activity.getIcon(0) ?: return
      val bitmap = Bitmap.createBitmap(ICON_SIZE_PX, ICON_SIZE_PX, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      drawable.setBounds(0, 0, ICON_SIZE_PX, ICON_SIZE_PX)
      drawable.draw(canvas)
      FileOutputStream(target).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
      bitmap.recycle()
    } catch (e: Exception) {
      target.delete()
    }
  }
}
