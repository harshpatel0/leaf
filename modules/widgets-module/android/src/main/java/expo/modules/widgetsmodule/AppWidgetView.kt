package expo.modules.widgetsmodule

import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.content.res.Configuration
import android.graphics.Color
import android.util.SizeF
import android.util.SparseIntArray
import android.view.ViewGroup
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/**
 * A real Android widget inside a Root card. Fills whatever size React Native
 * gives it and tells the widget that size (so it picks the right layout),
 * which is how resizing works: change the card's height and the widget
 * re-lays itself out.
 *
 * The same widget can be on screen twice (its Root card and the pinned
 * strip). Size is per widget, not per view, so every copy's size is reported
 * together: on Android 12+ the widget then lays out each copy for its own size.
 * Reports wait for the size to settle, so a card animating open doesn't flood
 * the widget with in-between sizes.
 */
class AppWidgetView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  // Let Android measure / lay out the hosted view (it isn't a React view).
  override val shouldUseAndroidLayout = true

  private var widgetId: Int = -1
  private var hostView: AppWidgetHostView? = null
  /** This copy's size in px, once laid out. */
  private var size: Pair<Int, Int>? = null
  private val report = Runnable { reportSizes(widgetId) }
  /** Pinned copies: if the widget is still loading when Leaf comes back, try again. */
  var autoReload = false
  private val reloadCheck = Runnable { reloadIfStale() }

  /** Leaf's seed colour and whether Leaf's theme is dark; null seed = leave the widget's own colours. */
  private var seedColor: Int? = null
  private var leafDark = true

  /** The last values the props gave, so each prop can re-apply with the other. */
  var seedProp: String? = null
  var leafDarkProp = true

  fun setColors(seed: String?, dark: Boolean) {
    seedProp = seed
    leafDarkProp = dark
    seedColor = seed?.let { runCatching { Color.parseColor(it) }.getOrNull() }
    leafDark = dark
    applyColors()
  }

  /**
   * Android 14+: widgets that use the system's Material You colours get Leaf's instead - a tonal
   * ramp of the seed. Android numbers tones from 0 (white) to 1000 (black); when Leaf's light/dark
   * differs from the phone's, the ramp is flipped, so the widget reads in Leaf's theme.
   */
  private fun applyColors() {
    if (Build.VERSION.SDK_INT < 34) return
    val host = hostView ?: return
    val seed = seedColor
    if (seed == null) {
      host.resetColorResources()
      return
    }
    val systemDark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    val flip = leafDark != systemDark
    val hsv = FloatArray(3)
    Color.colorToHSV(seed, hsv)
    val sat = hsv[1].coerceIn(0.25f, 1f)
    val map = SparseIntArray()
    for ((group, chroma, hueShift) in GROUPS) {
      for (tone in TONES) {
        val id = resources.getIdentifier("system_${group}_$tone", "color", "android")
        if (id == 0) continue
        var light = 1f - tone / 1000f
        if (flip) light = 1f - light
        map.put(id, hsl((hsv[0] + hueShift) % 360f, sat * chroma, light))
      }
    }
    host.setColorResources(map)
  }

  private fun hsl(h: Float, s: Float, l: Float): Int {
    val c = (1f - Math.abs(2f * l - 1f)) * s
    val x = c * (1f - Math.abs((h / 60f) % 2f - 1f))
    val m = l - c / 2f
    val (r, g, b) = when ((h / 60f).toInt() % 6) {
      0 -> Triple(c, x, 0f)
      1 -> Triple(x, c, 0f)
      2 -> Triple(0f, c, x)
      3 -> Triple(0f, x, c)
      4 -> Triple(x, 0f, c)
      else -> Triple(c, 0f, x)
    }
    return Color.rgb(((r + m) * 255).toInt().coerceIn(0, 255), ((g + m) * 255).toInt().coerceIn(0, 255), ((b + m) * 255).toInt().coerceIn(0, 255))
  }

  fun setWidgetId(id: Int) {
    if (id == widgetId) return
    unregister()
    widgetId = id
    removeAllViews()
    hostView = null
    size = null
    if (id < 0) return
    if (!createHostView()) return
    copies.getOrPut(id) { mutableSetOf() }.add(this)
    sizeChanged(width, height)
  }

  /** Makes the widget's view - which also fetches the latest views Android has for it. */
  private fun createHostView(): Boolean {
    val info = AppWidgetManager.getInstance(context).getAppWidgetInfo(widgetId) ?: return false
    val view = CanopyWidgetHost.get(context).createView(context.applicationContext, widgetId, info)
    view.setPadding(0, 0, 0, 0)
    removeAllViews()
    addView(view, LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    hostView = view
    applyColors()
    return true
  }

  /**
   * Still on its loading layout (or its error) - e.g. after the phone idled
   * and the widget's app was stopped: make the view again, which picks up
   * whatever Android has for it, and if that's nothing, ask the widget to update.
   */
  private fun reloadIfStale() {
    if (!autoReload || widgetId < 0 || !isAttachedToWindow) return
    if ((hostView as? TrackingHostView)?.hasContent != false) return
    try {
      if (!createHostView()) return
      // A fresh view hasn't had a size yet: report it again.
      reported.remove(widgetId)
      size = null
      sizeChanged(width, height)
      if ((hostView as? TrackingHostView)?.hasContent == false) requestUpdate()
    } catch (e: Exception) {
      // The widget's gone or the host isn't ready - the next return home tries again.
    }
  }

  private fun requestUpdate() {
    val now = SystemClock.elapsedRealtime()
    if (now - (lastUpdateRequest[widgetId] ?: 0L) < UPDATE_REQUEST_GAP_MS) return
    lastUpdateRequest[widgetId] = now
    val info = AppWidgetManager.getInstance(context).getAppWidgetInfo(widgetId) ?: return
    val intent = Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).apply {
      component = info.provider
      putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, intArrayOf(widgetId))
    }
    context.sendBroadcast(intent)
  }

  /** Checks a moment later: views the widget sent while Leaf was away are applied first. */
  private fun scheduleReloadCheck() {
    if (!autoReload) return
    removeCallbacks(reloadCheck)
    postDelayed(reloadCheck, RELOAD_CHECK_MS)
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    sizeChanged(w, h)
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    removeCallbacks(report)
    removeCallbacks(reloadCheck)
    unregister()
    // The other copies' sizes still stand; say so without this one.
    if (widgetId >= 0) reportSizes(widgetId)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (widgetId >= 0 && hostView != null) {
      copies.getOrPut(widgetId) { mutableSetOf() }.add(this)
      scheduleReport()
      scheduleReloadCheck()
    }
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    // Fill the whole view with the widget.
    hostView?.layout(0, 0, r - l, b - t)
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    hostView?.measure(
      MeasureSpec.makeMeasureSpec(measuredWidth, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(measuredHeight, MeasureSpec.EXACTLY),
    )
  }

  private fun unregister() {
    copies[widgetId]?.let {
      it.remove(this)
      if (it.isEmpty()) copies.remove(widgetId)
    }
  }

  private fun sizeChanged(w: Int, h: Int) {
    if (w <= 0 || h <= 0 || size == (w to h)) return
    size = w to h
    scheduleReport()
  }

  private fun scheduleReport() {
    removeCallbacks(report)
    postDelayed(report, SETTLE_MS)
  }

  companion object {
    private val TONES = listOf(0, 10, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000)
    /** Palette group, how much of the seed's colour it carries, and its hue shift. */
    private val GROUPS = listOf(
      Triple("accent1", 1f, 0f),
      Triple("accent2", 0.5f, 0f),
      Triple("accent3", 0.6f, 60f),
      Triple("neutral1", 0.08f, 0f),
      Triple("neutral2", 0.16f, 0f),
    )
    private const val SETTLE_MS = 120L
    private const val RELOAD_CHECK_MS = 1500L
    /** Don't ask a widget to update more often than this. */
    private const val UPDATE_REQUEST_GAP_MS = 30_000L
    private val lastUpdateRequest = mutableMapOf<Int, Long>()

    /** Leaf is in front again: every pinned copy checks it isn't stuck loading. */
    fun reloadStale() {
      copies.values.flatten().forEach { it.scheduleReloadCheck() }
    }

    /** Widget id → every copy of it on screen. */
    private val copies = mutableMapOf<Int, MutableSet<AppWidgetView>>()
    /** What was last told to each widget, to skip repeats. */
    private val reported = mutableMapOf<Int, List<Pair<Int, Int>>>()

    /** Tell the widget the size of every copy of it, in dp. */
    private fun reportSizes(id: Int) {
      val views = copies[id]?.filter { it.hostView != null && it.size != null } ?: return
      if (views.isEmpty()) return
      val sizes = views.mapNotNull { it.size }.distinct().sortedBy { it.second }
      if (reported[id] == sizes) return
      reported[id] = sizes
      val density = views.first().resources.displayMetrics.density
      val host = views.first().hostView ?: return
      try {
        if (Build.VERSION.SDK_INT >= 31) {
          host.updateAppWidgetSize(Bundle(), sizes.map { (w, h) -> SizeF(w / density, h / density) })
        } else {
          // One size only before Android 12: the smallest copy, so nothing is cut off in it.
          val (w, h) = sizes.first()
          @Suppress("DEPRECATION")
          host.updateAppWidgetSize(null, (w / density).toInt(), (h / density).toInt(), (w / density).toInt(), (h / density).toInt())
        }
      } catch (e: Exception) {
        // Some providers reject size updates - they still render at their default.
      }
    }
  }
}
