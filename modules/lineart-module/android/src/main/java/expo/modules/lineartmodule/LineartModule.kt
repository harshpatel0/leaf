package expo.modules.lineartmodule

import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.util.Base64
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import kotlin.math.min
import kotlin.math.sqrt

/** Square working resolution icons are resampled to before edge detection. */
private const val WORKING_SIZE = 128

class LineartModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val packageManager: PackageManager
    get() = context.packageManager

  override fun definition() = ModuleDefinition {
    Name("LineartModule")

    AsyncFunction("generateForPackage") { packageName: String ->
      try {
        val bitmap = drawableToBitmap(packageManager.getApplicationIcon(packageName), WORKING_SIZE)
        sobelLineArt(bitmap)?.let(::bitmapToBase64)
      } catch (e: Exception) {
        null
      }
    }

    AsyncFunction("generateFromBase64") { base64Png: String ->
      try {
        val bytes = Base64.decode(base64Png, Base64.DEFAULT)
        val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return@AsyncFunction null
        val bitmap = Bitmap.createScaledBitmap(decoded, WORKING_SIZE, WORKING_SIZE, true)
        sobelLineArt(bitmap)?.let(::bitmapToBase64)
      } catch (e: Exception) {
        null
      }
    }
  }

  private fun drawableToBitmap(drawable: Drawable, size: Int): Bitmap {
    if (drawable is BitmapDrawable && drawable.bitmap.width == size && drawable.bitmap.height == size) {
      return drawable.bitmap
    }
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    drawable.setBounds(0, 0, size, size)
    drawable.draw(canvas)
    return bitmap
  }

  /**
   * Grayscale -> Sobel gradient magnitude -> a transparent bitmap where alpha
   * follows edge strength and color is white: a white line-art silhouette of
   * the source icon's edges, normalized against that icon's own strongest edge.
   */
  private fun sobelLineArt(source: Bitmap): Bitmap? {
    val width = source.width
    val height = source.height
    if (width < 3 || height < 3) return null

    val pixels = IntArray(width * height)
    source.getPixels(pixels, 0, width, 0, 0, width, height)

    val gray = IntArray(width * height)
    for (i in pixels.indices) {
      val p = pixels[i]
      gray[i] = (0.299 * Color.red(p) + 0.587 * Color.green(p) + 0.114 * Color.blue(p)).toInt()
    }

    val gxKernel = intArrayOf(-1, 0, 1, -2, 0, 2, -1, 0, 1)
    val gyKernel = intArrayOf(-1, -2, -1, 0, 0, 0, 1, 2, 1)

    val magnitudes = IntArray(width * height)
    var maxMagnitude = 1
    for (y in 1 until height - 1) {
      for (x in 1 until width - 1) {
        var gx = 0
        var gy = 0
        var k = 0
        for (ky in -1..1) {
          for (kx in -1..1) {
            val sample = gray[(y + ky) * width + (x + kx)]
            gx += sample * gxKernel[k]
            gy += sample * gyKernel[k]
            k++
          }
        }
        val magnitude = min(255, sqrt((gx * gx + gy * gy).toDouble()).toInt())
        magnitudes[y * width + x] = magnitude
        if (magnitude > maxMagnitude) maxMagnitude = magnitude
      }
    }

    val output = IntArray(width * height)
    for (i in magnitudes.indices) {
      val alpha = (magnitudes[i] * 255 / maxMagnitude).coerceIn(0, 255)
      output[i] = Color.argb(alpha, 255, 255, 255)
    }

    val result = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    result.setPixels(output, 0, width, 0, 0, width, height)
    return result
  }

  private fun bitmapToBase64(bitmap: Bitmap): String {
    val stream = ByteArrayOutputStream()
    bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream)
    return Base64.encodeToString(stream.toByteArray(), Base64.NO_WRAP)
  }
}
