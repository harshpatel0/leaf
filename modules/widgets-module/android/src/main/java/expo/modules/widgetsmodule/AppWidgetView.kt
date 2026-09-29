package expo.modules.widgetsmodule

import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.view.ViewGroup
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/**
 * A real Android widget inside a Root card. Fills whatever size React Native
 * gives it and tells the widget that size (so it picks the right layout),
 * which is how resizing works: change the card's height and the widget
 * re-lays itself out.
 */
class AppWidgetView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  // Let Android measure / lay out the hosted view (it isn't a React view).
  override val shouldUseAndroidLayout = true

  private var widgetId: Int = -1
  private var hostView: AppWidgetHostView? = null
  private var lastSize: Pair<Int, Int>? = null

  fun setWidgetId(id: Int) {
    if (id == widgetId) return
    widgetId = id
    removeAllViews()
    hostView = null
    lastSize = null
    if (id < 0) return
    val info = AppWidgetManager.getInstance(context).getAppWidgetInfo(id) ?: return
    val view = CanopyWidgetHost.get(context).createView(context.applicationContext, id, info)
    view.setPadding(0, 0, 0, 0)
    addView(view, LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    hostView = view
    reportSize(width, height)
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    reportSize(w, h)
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

  /** Tell the widget its size in dp, so responsive widgets choose the right layout. */
  private fun reportSize(w: Int, h: Int) {
    val view = hostView ?: return
    if (w <= 0 || h <= 0 || lastSize == (w to h)) return
    lastSize = w to h
    val density = resources.displayMetrics.density
    val wDp = w / density
    val hDp = h / density
    try {
      if (Build.VERSION.SDK_INT >= 31) {
        view.updateAppWidgetSize(Bundle(), listOf(SizeF(wDp, hDp)))
      } else {
        @Suppress("DEPRECATION")
        view.updateAppWidgetSize(null, wDp.toInt(), hDp.toInt(), wDp.toInt(), hDp.toInt())
      }
    } catch (e: Exception) {
      // Some providers reject size updates — they still render at their default.
    }
  }
}
