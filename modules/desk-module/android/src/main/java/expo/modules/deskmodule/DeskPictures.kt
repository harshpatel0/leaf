package expo.modules.deskmodule

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.math.max

/** Sent as it is up to this size. Anything bigger is made smaller first. */
private const val SMALL = 400 * 1024L
private const val LONGEST_SIDE = 1920

/** For a computer that asks for a larger one, to fill its screen. As it is up to this size, too. */
private const val LARGEST_SIDE = 4096
private const val LARGE = 8 * 1024 * 1024L
/** Asked for no larger than this, it's an icon for a computer on Bluetooth, where every byte counts. */
private const val ICON_SIDE = 256
private const val GONE = "That picture is no longer on your phone"

/**
 * Pictures Leaf keeps in its own folders: app icons, covers, faces, the wallpaper. A computer knows their addresses only from
 * what it's been sent. Nothing but pictures, and nothing from anywhere else: files are DeskFolder's, with a permission.
 */
class DeskPictures(context: Context) {
  private val folders = listOf(context.filesDir, context.cacheDir).map { it.canonicalPath + File.separator }

  /** `size`: no longer than this each way. 0 for the usual. */
  fun read(address: String, size: Int): JSONObject {
    val uri = Uri.parse(address)
    val file = uri.path?.takeIf { uri.scheme == "file" }?.let { File(it).canonicalFile } ?: throw DeskRefusal(GONE)
    if (folders.none { file.path.startsWith(it) } || !file.isFile) throw DeskRefusal(GONE)
    val about = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, about)
    val type = about.outMimeType ?: throw DeskRefusal(GONE)
    val longest = if (size > 0) size.coerceIn(64, LARGEST_SIDE) else LONGEST_SIDE
    val side = max(about.outWidth, about.outHeight)
    if (size in 1..ICON_SIDE && side > longest) return smaller(file, side, longest, true)
    if (file.length() <= SMALL || (longest > LONGEST_SIDE && side <= longest && file.length() <= LARGE)) return JSONObject().put("type", type).put("data", Base64.encodeToString(file.readBytes(), Base64.NO_WRAP))
    return smaller(file, side, longest, false)
  }

  @Suppress("DEPRECATION")
  private fun smaller(file: File, side: Int, longest: Int, icon: Boolean): JSONObject {
    // Read at a half, a quarter…, then to size: a wallpaper can be larger than there's memory for.
    var step = 1
    while (side / (step * 2) >= longest) step *= 2
    val read = BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply { inSampleSize = step }) ?: throw DeskRefusal(GONE)
    val scale = longest.toFloat() / max(read.width, read.height)
    val fit = if (scale < 1) Bitmap.createScaledBitmap(read, max(1, (read.width * scale).toInt()), max(1, (read.height * scale).toInt()), true) else read
    return try {
      val (format, type) = when {
        icon -> Bitmap.CompressFormat.WEBP to "image/webp"
        fit.hasAlpha() -> Bitmap.CompressFormat.PNG to "image/png"
        else -> Bitmap.CompressFormat.JPEG to "image/jpeg"
      }
      val out = ByteArrayOutputStream()
      fit.compress(format, 85, out)
      JSONObject().put("type", type).put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
    } finally {
      if (fit !== read) fit.recycle()
      read.recycle()
    }
  }
}
