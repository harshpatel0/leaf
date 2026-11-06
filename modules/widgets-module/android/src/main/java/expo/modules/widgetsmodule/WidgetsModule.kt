package expo.modules.widgetsmodule

import android.app.Activity
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.view.View
import android.widget.RemoteViews
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream

private const val HOST_ID = 0x0CA7
private const val REQUEST_BIND = 0x0CA1
private const val REQUEST_CONFIGURE = 0x0CA2
private const val PREVIEW_DIR = "canopy-widget-previews"
private const val PREVIEW_MAX_EDGE = 480

/** One AppWidgetHost for the whole app, shared by the module and every hosted view. */
object CanopyWidgetHost {
  @Volatile
  private var host: AppWidgetHost? = null

  fun get(context: Context): AppWidgetHost =
    host ?: synchronized(this) {
      host ?: LeafWidgetHost(context.applicationContext).also { host = it }
    }
}

/** The app's widget host: its views remember whether the widget ever drew. */
private class LeafWidgetHost(context: Context) : AppWidgetHost(context, HOST_ID) {
  override fun onCreateView(context: Context, appWidgetId: Int, appWidget: AppWidgetProviderInfo?): AppWidgetHostView =
    TrackingHostView(context)
}

/**
 * A widget's view that knows whether it has real content - not still on its
 * loading layout (no views from the widget yet) or its "Can't load" error.
 *
 * It also shares updates between copies. The same widget can be on screen
 * twice (its Root card and the pinned strip), but AppWidgetHost sends a
 * widget's updates to one view only - the last one made - so the other copy
 * froze. Whichever copy gets an update hands it to the others on screen, and
 * a copy coming back on screen catches up on the latest it missed.
 */
class TrackingHostView(context: Context) : AppWidgetHostView(context) {
  var hasContent = false
    private set

  /** Which shared update this view shows (see `latest`). */
  private var shownSeq = 0L
  /** Applying one handed over from another copy: don't hand it on again. */
  private var sharing = false

  override fun updateAppWidget(remoteViews: RemoteViews?) {
    hasContent = remoteViews != null
    super.updateAppWidget(remoteViews)
    if (sharing) return
    val id = appWidgetId
    if (id == AppWidgetManager.INVALID_APPWIDGET_ID) return
    val seq = ++updateCount
    shownSeq = seq
    latest[id] = seq to remoteViews
    onScreen[id]?.filter { it !== this }?.forEach { it.show(seq, remoteViews) }
  }

  private fun show(seq: Long, remoteViews: RemoteViews?) {
    shownSeq = seq
    sharing = true
    try {
      updateAppWidget(remoteViews)
    } catch (e: Exception) {
      // A copy that can't take it keeps what it had.
    } finally {
      sharing = false
    }
  }

  override fun getErrorView(): View {
    hasContent = false
    return super.getErrorView()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    val id = appWidgetId
    if (id == AppWidgetManager.INVALID_APPWIDGET_ID) return
    onScreen.getOrPut(id) { mutableSetOf() }.add(this)
    // Updates went to another copy while this one was away.
    latest[id]?.let { (seq, views) -> if (seq != shownSeq) show(seq, views) }
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    val id = appWidgetId
    onScreen[id]?.let {
      it.remove(this)
      if (it.isEmpty()) onScreen.remove(id)
    }
  }

  companion object {
    private var updateCount = 0L
    /** Widget id → its latest update (numbered), for copies that missed it. */
    private val latest = mutableMapOf<Int, Pair<Long, RemoteViews?>>()
    /** Widget id → its copies on screen. */
    private val onScreen = mutableMapOf<Int, MutableSet<TrackingHostView>>()

    /** The widget was deleted: drop what's kept for it. */
    fun forget(widgetId: Int) {
      latest.remove(widgetId)
      onScreen.remove(widgetId)
    }
  }
}

/**
 * Hosts real Android home-screen widgets on Root. Lists what's installed,
 * allocates and binds a widget id (asking the user once via the system dialog
 * when needed), runs the widget's own setup screen if it has one, and deletes
 * ids when a card is removed. Rendering is AppWidgetView's job.
 */
class WidgetsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val manager: AppWidgetManager
    get() = AppWidgetManager.getInstance(context)

  /** A bind / configure in progress - resolved from onActivityResult. */
  private var pending: Pending? = null

  private data class Pending(val widgetId: Int, val provider: ComponentName, val promise: Promise)

  override fun definition() = ModuleDefinition {
    Name("WidgetsModule")

    // Widgets only update while the host listens - i.e. while Canopy is in front.
    OnActivityEntersForeground {
      safeHost { startListening() }
      // Pinned widgets that never came back (still loading after the phone idled) get another go.
      AppWidgetView.reloadStale()
    }
    OnActivityEntersBackground { safeHost { stopListening() } }
    OnCreate { safeHost { startListening() } }

    AsyncFunction("listProviders") {
      val density = context.resources.displayMetrics.density
      manager.getInstalledProvidersForProfile(Process.myUserHandle()).map { info -> providerToMap(info, density) }
    }

    // Allocates an id and binds the provider to it. If Android needs the user's
    // OK it shows its "Allow Canopy to create widgets?" dialog; then the widget's
    // own configure screen if it has one. Resolves the id, or null if cancelled.
    AsyncFunction("addWidget") { flattenedProvider: String, promise: Promise ->
      val provider = ComponentName.unflattenFromString(flattenedProvider)
        ?: return@AsyncFunction promise.resolve(null)
      val activity = appContext.currentActivity ?: return@AsyncFunction promise.resolve(null)
      pending?.promise?.resolve(null)

      val host = CanopyWidgetHost.get(context)
      val id = host.allocateAppWidgetId()
      pending = Pending(id, provider, promise)

      if (manager.bindAppWidgetIdIfAllowed(id, provider)) {
        configureOrFinish(activity, id)
      } else {
        val intent = Intent(AppWidgetManager.ACTION_APPWIDGET_BIND).apply {
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER, provider)
        }
        activity.startActivityForResult(intent, REQUEST_BIND)
      }
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { activity, payload ->
      val current = pending ?: return@OnActivityResult
      when (payload.requestCode) {
        REQUEST_BIND -> {
          if (payload.resultCode == Activity.RESULT_OK) configureOrFinish(activity, current.widgetId) else cancel()
        }
        REQUEST_CONFIGURE -> {
          if (payload.resultCode == Activity.RESULT_OK) finish(current.widgetId) else cancel()
        }
      }
    }

    Function("deleteWidget") { widgetId: Int ->
      safeHost { deleteAppWidgetId(widgetId) }
      // Its copies live on the main thread.
      Handler(Looper.getMainLooper()).post { TrackingHostView.forget(widgetId) }
    }

    // Re-run a widget's setup screen (to change its settings later).
    AsyncFunction("reconfigureWidget") { widgetId: Int ->
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      val info = manager.getAppWidgetInfo(widgetId) ?: return@AsyncFunction false
      if (info.configure == null) return@AsyncFunction false
      try {
        CanopyWidgetHost.get(context).startAppWidgetConfigureActivityForResult(activity, widgetId, 0, REQUEST_CONFIGURE + 1, null)
        true
      } catch (e: Exception) {
        false
      }
    }.runOnQueue(Queues.MAIN)

    View(AppWidgetView::class) {
      Prop("widgetId") { view: AppWidgetView, widgetId: Int ->
        view.setWidgetId(widgetId)
      }
      Prop("colorSeed") { view: AppWidgetView, seed: String? ->
        view.setColors(seed, view.leafDarkProp)
      }
      Prop("leafDark") { view: AppWidgetView, dark: Boolean ->
        view.leafDarkProp = dark
        view.setColors(view.seedProp, dark)
      }
      Prop("autoReload") { view: AppWidgetView, autoReload: Boolean ->
        view.autoReload = autoReload
      }
    }
  }

  private fun configureOrFinish(activity: Activity, widgetId: Int) {
    val info = manager.getAppWidgetInfo(widgetId)
    if (info?.configure != null) {
      try {
        CanopyWidgetHost.get(context).startAppWidgetConfigureActivityForResult(activity, widgetId, 0, REQUEST_CONFIGURE, null)
        return
      } catch (e: Exception) {
        // Some configure activities aren't exported; the widget still works unconfigured.
      }
    }
    finish(widgetId)
  }

  private fun finish(widgetId: Int) {
    pending?.promise?.resolve(widgetId)
    pending = null
  }

  private fun cancel() {
    pending?.let { current ->
      safeHost { deleteAppWidgetId(current.widgetId) }
      current.promise.resolve(null)
    }
    pending = null
  }

  private inline fun safeHost(block: AppWidgetHost.() -> Unit) {
    try {
      CanopyWidgetHost.get(context).block()
    } catch (e: Exception) {
      // Host not ready (no context) - ignore; the next call retries.
    }
  }

  private fun providerToMap(info: AppWidgetProviderInfo, density: Float): Map<String, Any?> {
    val pm = context.packageManager
    val appLabel = try {
      pm.getApplicationLabel(pm.getApplicationInfo(info.provider.packageName, 0)).toString()
    } catch (e: Exception) {
      info.provider.packageName
    }
    val resize = info.resizeMode
    return mapOf(
      "provider" to info.provider.flattenToString(),
      "packageName" to info.provider.packageName,
      "label" to info.loadLabel(pm),
      "appLabel" to appLabel,
      "previewUri" to previewUri(info),
      "minWidthDp" to (info.minWidth / density).toDouble(),
      "minHeightDp" to (info.minHeight / density).toDouble(),
      "minResizeHeightDp" to ((if (info.minResizeHeight > 0) info.minResizeHeight else info.minHeight) / density).toDouble(),
      "maxResizeHeightDp" to (if (Build.VERSION.SDK_INT >= 31 && info.maxResizeHeight > 0) info.maxResizeHeight / density else null)?.toDouble(),
      "resizesVertically" to ((resize and AppWidgetProviderInfo.RESIZE_VERTICAL) != 0),
      "resizesHorizontally" to ((resize and AppWidgetProviderInfo.RESIZE_HORIZONTAL) != 0),
      "hasConfigure" to (info.configure != null),
    )
  }

  /** The widget's preview image (or its app icon), cached as a PNG. */
  private fun previewUri(info: AppWidgetProviderInfo): String? {
    val dir = File(context.cacheDir, PREVIEW_DIR).apply { mkdirs() }
    val file = File(dir, "${info.provider.flattenToString().hashCode().toUInt()}.png")
    if (!file.exists()) {
      val density = context.resources.displayMetrics.densityDpi
      val drawable = try {
        info.loadPreviewImage(context, density) ?: info.loadIcon(context, density)
      } catch (e: Exception) {
        null
      } ?: return null
      val bitmap = drawableToBitmap(drawable) ?: return null
      FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
    return "file://${file.absolutePath}"
  }

  private fun drawableToBitmap(drawable: Drawable): Bitmap? {
    if (drawable is BitmapDrawable && drawable.bitmap != null) {
      val b = drawable.bitmap
      val scale = minOf(1f, PREVIEW_MAX_EDGE.toFloat() / maxOf(b.width, b.height))
      return if (scale < 1f) Bitmap.createScaledBitmap(b, (b.width * scale).toInt(), (b.height * scale).toInt(), true) else b
    }
    val w = drawable.intrinsicWidth.takeIf { it > 0 } ?: PREVIEW_MAX_EDGE
    val h = drawable.intrinsicHeight.takeIf { it > 0 } ?: PREVIEW_MAX_EDGE
    val scale = minOf(1f, PREVIEW_MAX_EDGE.toFloat() / maxOf(w, h))
    val bitmap = Bitmap.createBitmap((w * scale).toInt().coerceAtLeast(1), (h * scale).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
    drawable.setBounds(0, 0, bitmap.width, bitmap.height)
    drawable.draw(Canvas(bitmap))
    return bitmap
  }
}
