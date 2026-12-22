package expo.modules.frostmodule

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * One blurred copy per background picture (and, for cutouts, one sharp screen-size
 * copy), made off the main thread and shared by every FrostView. Keeps only the
 * latest picture of each.
 */
object FrostCache {
  /**
   * About a 32 px blur on the full-size screen (twice expo-blur's at
   * intensity 60): blur a quarter-size copy by a quarter of that, then let the
   * GPU scale it back up - bilinear filtering smooths what's left.
   */
  private const val DOWNSCALE = 4
  private const val RADIUS = 8

  private val executor = Executors.newSingleThreadExecutor()
  private val main = Handler(Looper.getMainLooper())

  private data class Key(val uri: String, val sharp: Boolean)

  /** The latest picture, blurred (false) and sharp (true). */
  private val cached = mutableMapOf<Boolean, Pair<String, Bitmap>>()
  private val waiting = mutableMapOf<Key, MutableList<(Bitmap) -> Unit>>()

  /** Calls back on the main thread with the picture, blurred or [sharp] (straight away if it's ready). */
  fun get(context: Context, uri: String, sharp: Boolean, callback: (Bitmap) -> Unit) {
    val ready = cached[sharp]
    if (ready != null && ready.first == uri && !ready.second.isRecycled) {
      callback(ready.second)
      return
    }
    val key = Key(uri, sharp)
    val list = waiting[key]
    if (list != null) {
      list.add(callback)
      return
    }
    waiting[key] = mutableListOf(callback)
    val appContext = context.applicationContext
    executor.execute {
      val bitmap = try {
        build(appContext, uri, sharp)
      } catch (_: Throwable) {
        null
      }
      main.post {
        val callbacks = waiting.remove(key) ?: return@post
        if (bitmap == null) return@post
        cached[sharp] = uri to bitmap
        callbacks.forEach { it(bitmap) }
      }
    }
  }

  private fun build(context: Context, uri: String, sharp: Boolean): Bitmap? {
    val screen = context.resources.displayMetrics
    val shrink = if (sharp) 1 else DOWNSCALE
    val targetW = max(1, screen.widthPixels / shrink)
    val targetH = max(1, screen.heightPixels / shrink)

    // Decode at roughly the size we need, not the full photo.
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    open(context, uri) { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
    var sample = 1
    while (bounds.outWidth / (sample * 2) >= targetW && bounds.outHeight / (sample * 2) >= targetH) sample *= 2
    val decoded = open(context, uri) {
      BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
    } ?: return null

    // Keep the picture's shape (FrostView fits it `cover`, like the background):
    // just big enough to cover the screen (a quarter-size one when it's to be blurred).
    val scale = max(targetW.toFloat() / decoded.width, targetH.toFloat() / decoded.height).coerceAtMost(1f)
    val scaled = Bitmap.createScaledBitmap(
      decoded,
      max(1, (decoded.width * scale).roundToInt()),
      max(1, (decoded.height * scale).roundToInt()),
      true,
    )
    val small = scaled.copy(Bitmap.Config.ARGB_8888, true)
    if (scaled !== decoded) scaled.recycle()
    decoded.recycle()

    if (!sharp) stackBlur(small, RADIUS)
    // A hardware bitmap lives on the GPU: uploaded once, never again.
    return if (Build.VERSION.SDK_INT >= 26) small.copy(Bitmap.Config.HARDWARE, false) ?: small else small
  }

  private fun <T> open(context: Context, uri: String, read: (java.io.InputStream) -> T): T? {
    val parsed = Uri.parse(uri)
    val stream = if (parsed.scheme == null || parsed.scheme == "file") {
      java.io.FileInputStream(parsed.path ?: uri)
    } else {
      context.contentResolver.openInputStream(parsed)
    } ?: return null
    return stream.use(read)
  }

  /** Mario Klingemann's stack blur, in place - close to a gaussian, and quick on a small bitmap. */
  private fun stackBlur(bitmap: Bitmap, radius: Int) {
    val w = bitmap.width
    val h = bitmap.height
    val pix = IntArray(w * h)
    bitmap.getPixels(pix, 0, w, 0, 0, w, h)

    val wm = w - 1
    val hm = h - 1
    val div = radius + radius + 1
    val r = IntArray(w * h)
    val g = IntArray(w * h)
    val b = IntArray(w * h)
    val vmin = IntArray(max(w, h))
    var divsum = (div + 1) shr 1
    divsum *= divsum
    val dv = IntArray(256 * divsum) { it / divsum }
    val stack = Array(div) { IntArray(3) }
    val r1 = radius + 1

    var yi = 0
    var yw = 0
    for (y in 0 until h) {
      var rinsum = 0; var ginsum = 0; var binsum = 0
      var routsum = 0; var goutsum = 0; var boutsum = 0
      var rsum = 0; var gsum = 0; var bsum = 0
      for (i in -radius..radius) {
        val p = pix[yi + minOf(wm, max(i, 0))]
        val sir = stack[i + radius]
        sir[0] = (p and 0xff0000) shr 16
        sir[1] = (p and 0x00ff00) shr 8
        sir[2] = p and 0x0000ff
        val rbs = r1 - kotlin.math.abs(i)
        rsum += sir[0] * rbs; gsum += sir[1] * rbs; bsum += sir[2] * rbs
        if (i > 0) { rinsum += sir[0]; ginsum += sir[1]; binsum += sir[2] } else { routsum += sir[0]; goutsum += sir[1]; boutsum += sir[2] }
      }
      var stackpointer = radius
      for (x in 0 until w) {
        r[yi] = dv[rsum]; g[yi] = dv[gsum]; b[yi] = dv[bsum]
        rsum -= routsum; gsum -= goutsum; bsum -= boutsum
        val stackstart = stackpointer - radius + div
        var sir = stack[stackstart % div]
        routsum -= sir[0]; goutsum -= sir[1]; boutsum -= sir[2]
        if (y == 0) vmin[x] = minOf(x + radius + 1, wm)
        val p = pix[yw + vmin[x]]
        sir[0] = (p and 0xff0000) shr 16
        sir[1] = (p and 0x00ff00) shr 8
        sir[2] = p and 0x0000ff
        rinsum += sir[0]; ginsum += sir[1]; binsum += sir[2]
        rsum += rinsum; gsum += ginsum; bsum += binsum
        stackpointer = (stackpointer + 1) % div
        sir = stack[stackpointer % div]
        routsum += sir[0]; goutsum += sir[1]; boutsum += sir[2]
        rinsum -= sir[0]; ginsum -= sir[1]; binsum -= sir[2]
        yi++
      }
      yw += w
    }
    for (x in 0 until w) {
      var rinsum = 0; var ginsum = 0; var binsum = 0
      var routsum = 0; var goutsum = 0; var boutsum = 0
      var rsum = 0; var gsum = 0; var bsum = 0
      var yp = -radius * w
      for (i in -radius..radius) {
        yi = max(0, yp) + x
        val sir = stack[i + radius]
        sir[0] = r[yi]; sir[1] = g[yi]; sir[2] = b[yi]
        val rbs = r1 - kotlin.math.abs(i)
        rsum += r[yi] * rbs; gsum += g[yi] * rbs; bsum += b[yi] * rbs
        if (i > 0) { rinsum += sir[0]; ginsum += sir[1]; binsum += sir[2] } else { routsum += sir[0]; goutsum += sir[1]; boutsum += sir[2] }
        if (i < hm) yp += w
      }
      yi = x
      var stackpointer = radius
      for (y in 0 until h) {
        pix[yi] = (0xff000000.toInt()) or (dv[rsum] shl 16) or (dv[gsum] shl 8) or dv[bsum]
        rsum -= routsum; gsum -= goutsum; bsum -= boutsum
        val stackstart = stackpointer - radius + div
        var sir = stack[stackstart % div]
        routsum -= sir[0]; goutsum -= sir[1]; boutsum -= sir[2]
        if (x == 0) vmin[y] = minOf(y + r1, hm) * w
        val p = x + vmin[y]
        sir[0] = r[p]; sir[1] = g[p]; sir[2] = b[p]
        rinsum += sir[0]; ginsum += sir[1]; binsum += sir[2]
        rsum += rinsum; gsum += ginsum; bsum += binsum
        stackpointer = (stackpointer + 1) % div
        sir = stack[stackpointer]
        routsum += sir[0]; goutsum += sir[1]; boutsum += sir[2]
        rinsum -= sir[0]; ginsum -= sir[1]; binsum -= sir[2]
        yi += w
      }
    }
    bitmap.setPixels(pix, 0, w, 0, 0, w, h)
  }
}
