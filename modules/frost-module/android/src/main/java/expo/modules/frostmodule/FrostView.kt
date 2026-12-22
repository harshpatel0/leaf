package expo.modules.frostmodule

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.view.ViewTreeObserver
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/**
 * Frosted glass without a live blur: draws this view's slice of a blurred copy
 * of Leaf's background picture, lined up with where the picture sits behind it.
 *
 * The blurred copy is made once per picture (FrostCache) and shared by every
 * FrostView, so the GPU uploads it once - a live blur view instead re-blurs the
 * whole screen into its own offscreen buffer every frame, and a screenful of
 * them evicts every other texture (photo, icons) so those re-upload each frame.
 *
 * Moving with pages, scrolling and animations: before each frame it checks
 * where it is in the window and redraws only if that changed.
 */
class FrostView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private var source: String? = null
  /** The picture itself rather than the blurred copy: a cutout onto it. */
  private var sharp = false
  private var frost: Bitmap? = null
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
  private val location = IntArray(2)
  private var drawnX = Int.MIN_VALUE
  private var drawnY = Int.MIN_VALUE
  private var drawnRootW = 0
  private var drawnRootH = 0

  private val preDraw = ViewTreeObserver.OnPreDrawListener {
    if (frost != null) {
      getLocationInWindow(location)
      val root = rootView
      if (location[0] != drawnX || location[1] != drawnY || root.width != drawnRootW || root.height != drawnRootH) {
        invalidate()
      }
    }
    true
  }

  init {
    setWillNotDraw(false)
  }

  fun setSource(uri: String?) {
    if (uri == source) return
    source = uri
    reload()
  }

  fun setSharp(value: Boolean) {
    if (value == sharp) return
    sharp = value
    reload()
  }

  private fun reload() {
    frost = null
    invalidate()
    load()
  }

  /**
   * Asks the cache for the picture, blurred or sharp. A build that fails (low memory right after coming back, the file replaced at that
   * moment) is never retried by the cache, so this is asked again whenever the view is attached, the window regains focus, or
   * a draw finds its bitmap gone - otherwise that surface would stay flat for good.
   */
  private fun load() {
    val uri = source ?: return
    if (frost != null) return
    val wantSharp = sharp
    FrostCache.get(context, uri, wantSharp) { bitmap ->
      if (source == uri && sharp == wantSharp) {
        frost = bitmap
        invalidate()
      }
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnPreDrawListener(preDraw)
    load()
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    if (hasWindowFocus) load()
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnPreDrawListener(preDraw)
    super.onDetachedFromWindow()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val bitmap = frost ?: return
    if (bitmap.isRecycled) {
      frost = null
      load()
      return
    }
    getLocationInWindow(location)
    val root = rootView
    drawnX = location[0]
    drawnY = location[1]
    drawnRootW = root.width
    drawnRootH = root.height
    if (drawnRootW == 0 || drawnRootH == 0) return

    // The background is drawn `cover` over the whole window: match it.
    val scale = maxOf(drawnRootW.toFloat() / bitmap.width, drawnRootH.toFloat() / bitmap.height)
    val offsetX = (drawnRootW - bitmap.width * scale) / 2f
    val offsetY = (drawnRootH - bitmap.height * scale) / 2f

    val save = canvas.save()
    canvas.clipRect(0, 0, width, height)
    canvas.translate(offsetX - drawnX, offsetY - drawnY)
    canvas.scale(scale, scale)
    canvas.drawBitmap(bitmap, 0f, 0f, paint)
    canvas.restoreToCount(save)
  }
}
