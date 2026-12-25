package expo.modules.deskmodule

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Base64
import android.util.Size
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream

private const val PAGE = 60
private const val LARGEST = 2048
private const val GONE = "That’s no longer on your phone"

/** Photos and videos, newest first, as Android's own list has them. */
class DeskPhotos(private val context: Context) {
  private val files = MediaStore.Files.getContentUri("external")

  /** A page of them. `before` is where the last page ended: `<when>.<id>`. */
  fun list(before: String?): JSONObject {
    val kinds = "${MediaStore.Files.FileColumns.MEDIA_TYPE} IN (${MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE}, ${MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO})"
    val added = MediaStore.MediaColumns.DATE_ADDED
    val key = MediaStore.MediaColumns._ID
    val from = before?.split(".")?.mapNotNull { it.toLongOrNull() }?.takeIf { it.size == 2 }
    val where = if (from == null) kinds else "$kinds AND ($added < ? OR ($added = ? AND $key < ?))"
    val values = from?.let { (time, id) -> arrayOf("$time", "$time", "$id") }
    val columns = arrayOf(key, added, MediaStore.Files.FileColumns.MEDIA_TYPE, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.SIZE)

    val items = JSONArray()
    var last: String? = null
    var more = false
    context.contentResolver.query(files, columns, where, values, "$added DESC, $key DESC")?.use { rows ->
      while (rows.moveToNext()) {
        if (items.length() == PAGE) {
          more = true
          break
        }
        items.put(
          JSONObject()
            .put("id", rows.getLong(0).toString())
            .put("time", rows.getLong(1) * 1000)
            .put("video", rows.getInt(2) == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO)
            .put("name", rows.getString(3).orEmpty())
            .put("size", rows.getLong(4)),
        )
        last = "${rows.getLong(1)}.${rows.getLong(0)}"
      }
    }
    return JSONObject().put("items", items).put("before", if (more) last else JSONObject.NULL)
  }

  private class Found(val uri: Uri, val video: Boolean, val name: String, val size: Long)

  private fun find(id: String): Found {
    val number = id.toLongOrNull() ?: throw DeskRefusal(GONE)
    val columns = arrayOf(MediaStore.Files.FileColumns.MEDIA_TYPE, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.SIZE)
    return context.contentResolver.query(ContentUris.withAppendedId(files, number), columns, null, null, null)?.use { row ->
      if (!row.moveToFirst()) return@use null
      // That list has every file in it. Only these two kinds are what was allowed.
      val table = when (row.getInt(0)) {
        MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
        else -> return@use null
      }
      Found(ContentUris.withAppendedId(table, number), table == MediaStore.Video.Media.EXTERNAL_CONTENT_URI, row.getString(1) ?: "Photo", row.getLong(2))
    } ?: throw DeskRefusal(GONE)
  }

  /** A small copy, or a still from a video, as a JPEG in base64: no wider or taller than `size`. */
  fun picture(id: String, size: Int): String {
    val found = find(id)
    val side = size.coerceIn(64, LARGEST)
    val bitmap = try {
      if (Build.VERSION.SDK_INT >= 29) context.contentResolver.loadThumbnail(found.uri, Size(side, side), null) else old(id.toLong(), found.video)
    } catch (_: java.io.IOException) {
      null
    } ?: throw DeskRefusal("Your phone can’t show that one")
    return try {
      val jpeg = ByteArrayOutputStream()
      bitmap.compress(Bitmap.CompressFormat.JPEG, 80, jpeg)
      Base64.encodeToString(jpeg.toByteArray(), Base64.NO_WRAP)
    } finally {
      bitmap.recycle()
    }
  }

  @Suppress("DEPRECATION")
  private fun old(id: Long, video: Boolean): Bitmap? =
    if (video) MediaStore.Video.Thumbnails.getThumbnail(context.contentResolver, id, MediaStore.Video.Thumbnails.MINI_KIND, null)
    else MediaStore.Images.Thumbnails.getThumbnail(context.contentResolver, id, MediaStore.Images.Thumbnails.MINI_KIND, null)

  fun open(id: String): DeskStore.Source {
    val found = find(id)
    val file = context.contentResolver.openAssetFileDescriptor(found.uri, "r") ?: throw DeskRefusal(GONE)
    // Android's list can be behind the file itself.
    val size = file.length.takeIf { it >= 0 } ?: found.size
    return DeskStore.Source(found.name, size, file.createInputStream())
  }
}
