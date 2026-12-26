package expo.modules.deskmodule

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.media.ThumbnailUtils
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.util.Base64
import android.util.Size
import androidx.annotation.RequiresApi
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import kotlin.math.max

private const val PAGE = 60
/** Read first of photos of the same size: most that differ do so here, which saves reading long videos. */
private const val START = 64 * 1024
private const val LARGEST = 4096
private const val THUMB = 512
private const val GONE = "That’s no longer on your phone"
private const val KINDS =
  "(${MediaStore.Files.FileColumns.MEDIA_TYPE} IN (${MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE}, ${MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO}))"

/** Photos and videos, newest first, as Android's own list has them. */
class DeskPhotos(private val context: Context) {
  private val files = MediaStore.Files.getContentUri("external")

  /** The folders they're in, the one used last first. */
  fun albums(): JSONArray {
    class Album(val name: String, val cover: String, var count: Int = 0)
    val albums = LinkedHashMap<String, Album>()
    val columns = arrayOf(MediaStore.MediaColumns._ID, MediaStore.Images.ImageColumns.BUCKET_ID, MediaStore.Images.ImageColumns.BUCKET_DISPLAY_NAME)
    context.contentResolver.query(files, columns, KINDS, null, "${MediaStore.MediaColumns.DATE_ADDED} DESC, ${MediaStore.MediaColumns._ID} DESC")?.use { rows ->
      while (rows.moveToNext()) {
        val id = rows.getString(1) ?: continue
        albums.getOrPut(id) { Album(rows.getString(2) ?: "Other", rows.getLong(0).toString()) }.count++
      }
    }
    return JSONArray(albums.map { (id, album) -> JSONObject().put("id", id).put("name", album.name).put("count", album.count).put("cover", album.cover) })
  }

  /** Other files Android has noticed lately, newest first. More than are wanted, as some won't be shown. */
  @Suppress("DEPRECATION")
  fun recentFiles(): List<File> {
    val path = MediaStore.MediaColumns.DATA
    val found = ArrayList<File>()
    // Folders are in the list too, without a type.
    val where = "NOT $KINDS AND ${MediaStore.MediaColumns.MIME_TYPE} IS NOT NULL AND ${MediaStore.MediaColumns.SIZE} > 0 AND $path NOT LIKE '%/Android/%'"
    context.contentResolver.query(files, arrayOf(path), where, null, "${MediaStore.MediaColumns.DATE_MODIFIED} DESC")?.use { rows ->
      while (found.size < 120 && rows.moveToNext()) rows.getString(0)?.let { found.add(File(it)) }
    }
    return found
  }

  /** The newest screenshot, if it was taken since `since` (milliseconds). By its folder, or the name most phones give one. */
  @Suppress("DEPRECATION")
  fun screenshot(since: Long): Map<String, Any>? {
    val added = MediaStore.MediaColumns.DATE_ADDED
    val where = "$added >= ? AND (${MediaStore.MediaColumns.DATA} LIKE '%/Screenshots/%' OR ${MediaStore.MediaColumns.DISPLAY_NAME} LIKE 'Screenshot%')"
    return context.contentResolver.query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, arrayOf(MediaStore.MediaColumns._ID, added), where, arrayOf("${since / 1000}"), "$added DESC")?.use { row ->
      if (row.moveToFirst()) mapOf("id" to row.getLong(0).toString(), "time" to row.getLong(1) * 1000.0) else null
    }
  }

  /** For reading any part of a video. */
  fun seek(id: String): Pair<String?, FileInputStream> {
    val found = find(id)
    val file = context.contentResolver.openFileDescriptor(found.uri, "r") ?: throw DeskRefusal(GONE)
    return context.contentResolver.getType(found.uri) to ParcelFileDescriptor.AutoCloseInputStream(file)
  }

  /** A page of them. `before` is where the last page ended: `<when>.<id>`. `album`: only what's in it. */
  fun list(before: String?, album: String?): JSONObject {
    val kinds = if (album == null) KINDS else "$KINDS AND ${MediaStore.Images.ImageColumns.BUCKET_ID} = ?"
    val inAlbum = listOfNotNull(album)
    val added = MediaStore.MediaColumns.DATE_ADDED
    val key = MediaStore.MediaColumns._ID
    val from = before?.split(".")?.mapNotNull { it.toLongOrNull() }?.takeIf { it.size == 2 }
    val where = if (from == null) kinds else "$kinds AND ($added < ? OR ($added = ? AND $key < ?))"
    val values = (inAlbum + from?.let { (time, id) -> listOf("$time", "$time", "$id") }.orEmpty()).toTypedArray().ifEmpty { null }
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
    return JSONObject().put("items", items).put("before", if (more) last else JSONObject.NULL).put("bin", BIN)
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

  /** Where one is kept. */
  @Suppress("DEPRECATION")
  private fun placeOf(from: Uri, where: String?, values: Array<String>?): File? {
    val path = MediaStore.MediaColumns.DATA
    return context.contentResolver.query(from, arrayOf(path), where, values, null)?.use { row -> if (row.moveToFirst()) row.getString(0)?.let(::File) else null }
  }

  fun fileOf(id: String): File = placeOf(find(id).uri, null, null)?.canonicalFile ?: throw DeskRefusal(GONE)

  /** Into the phone's bin, which Android empties of what's been in it for 30 days. False from a phone too old to have one: nothing's done. */
  fun bin(id: String): Boolean {
    if (!BIN) return false
    val gone = try {
      context.contentResolver.update(find(id).uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_TRASHED, 1) }, null, null)
    } catch (_: DeskRefusal) {
      // It's gone already.
      return true
    }
    if (gone == 0) throw DeskRefusal("Your phone couldn’t delete that")
    return true
  }

  /**
   * Those that are the same to the byte, together, the ones that take the most space first. In each, the one to keep is first: the camera's own if it's
   * there, or else the oldest. `stop`: nobody's waiting for it any more.
   */
  @Suppress("DEPRECATION")
  fun copies(stop: () -> Boolean): JSONArray {
    class One(val id: Long, val time: Long, val video: Boolean, val name: String, val album: String, val file: File)
    val sizes = HashMap<Long, MutableList<One>>()
    val columns = arrayOf(MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DATE_ADDED, MediaStore.Files.FileColumns.MEDIA_TYPE, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.Images.ImageColumns.BUCKET_DISPLAY_NAME, MediaStore.MediaColumns.DATA, MediaStore.MediaColumns.SIZE)
    context.contentResolver.query(files, columns, KINDS, null, null)?.use { rows ->
      while (rows.moveToNext()) {
        val file = File(rows.getString(5) ?: continue)
        val size = rows.getLong(6).takeIf { it > 0 } ?: continue
        sizes.getOrPut(size) { ArrayList() }.add(One(rows.getLong(0), rows.getLong(1), rows.getInt(2) == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO, rows.getString(3).orEmpty(), rows.getString(4) ?: "Other", file))
      }
    }
    val same = ArrayList<Pair<Long, List<One>>>()
    val alike = { some: List<One>, most: Long -> some.groupBy { digest(it.file, most, stop) }.filter { (sum, group) -> sum != null && group.size > 1 }.values }
    for ((size, some) in sizes) {
      if (some.size < 2) continue
      for (maybe in alike(some, START.toLong())) for (group in alike(maybe, Long.MAX_VALUE)) same.add(size to group)
    }
    return JSONArray(same.sortedByDescending { (size, group) -> size * (group.size - 1) }.map { (size, group) ->
      JSONArray(group.sortedWith(compareBy({ "/DCIM/Camera/" !in it.file.path }, { it.time }, { it.id })).map {
        JSONObject().put("id", it.id.toString()).put("time", it.time * 1000).put("video", it.video).put("name", it.name).put("size", size).put("album", it.album)
      })
    })
  }

  /** Of the first `most` bytes. Null when it can't be read. */
  private fun digest(file: File, most: Long, stop: () -> Boolean): String? = try {
    val sum = MessageDigest.getInstance("SHA-256")
    val bytes = ByteArray(START)
    var left = most
    file.inputStream().use {
      while (left > 0) {
        if (stop()) throw DeskRefusal("Stopped")
        val n = it.read(bytes, 0, minOf(left, bytes.size.toLong()).toInt())
        if (n < 0) break
        sum.update(bytes, 0, n)
        left -= n
      }
    }
    Base64.encodeToString(sum.digest(), Base64.NO_WRAP)
  } catch (_: java.io.IOException) {
    null
  }

  /** An album is the folder its photos are in. */
  fun folderOf(album: String): File =
    placeOf(files, "$KINDS AND ${MediaStore.Images.ImageColumns.BUCKET_ID} = ?", arrayOf(album))?.canonicalFile?.parentFile ?: throw DeskRefusal("That album is no longer on your phone")

  /** A small copy, or a still from a video, as a JPEG in base64: no wider or taller than `size`. */
  fun picture(id: String, size: Int): String {
    val found = find(id)
    val side = size.coerceIn(64, LARGEST)
    val bitmap = try {
      when {
        // Android's own small copies are never wider than about half the screen, whatever's asked for.
        side > THUMB && Build.VERSION.SDK_INT >= 28 && !found.video -> whole(ImageDecoder.createSource(context.contentResolver, found.uri), side) { if (Build.VERSION.SDK_INT >= 29) small(found.uri, side) else null }
        Build.VERSION.SDK_INT >= 29 -> small(found.uri, side)
        else -> old(id.toLong(), found.video)
      }
    } catch (_: java.io.IOException) {
      null
    }
    return jpeg(bitmap, side)
  }

  @RequiresApi(29)
  private fun small(photo: Uri, side: Int): Bitmap = context.contentResolver.loadThumbnail(photo, Size(side, side), null)

  /** From the photo itself, the right way up. `otherwise`: for a kind it can't read, which Android may still have a small copy of. */
  @RequiresApi(28)
  private fun whole(photo: ImageDecoder.Source, side: Int, otherwise: () -> Bitmap?): Bitmap? = try {
    ImageDecoder.decodeBitmap(photo) { decoder, about, _ ->
      decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      val scale = side.toFloat() / max(about.size.width, about.size.height)
      if (scale < 1) decoder.setTargetSize(max(1, (about.size.width * scale).toInt()), max(1, (about.size.height * scale).toInt()))
    }
  } catch (_: java.io.IOException) {
    otherwise()
  }

  /** The same for any picture, video or song (its cover), wherever it is. */
  fun pictureOf(file: File, type: String?, size: Int): String {
    val longest = size.coerceIn(64, LARGEST)
    val side = Size(longest, longest)
    val bitmap = try {
      when {
        Build.VERSION.SDK_INT < 29 -> null
        // Android would settle for the tiny one some cameras put inside a photo.
        longest > THUMB && type?.startsWith("image/") == true ->
          whole(ImageDecoder.createSource(file), longest) { ThumbnailUtils.createImageThumbnail(file, side, null) }
        type?.startsWith("image/") == true -> ThumbnailUtils.createImageThumbnail(file, side, null)
        type?.startsWith("video/") == true -> ThumbnailUtils.createVideoThumbnail(file, side, null)
        type?.startsWith("audio/") == true -> ThumbnailUtils.createAudioThumbnail(file, side, null)
        else -> null
      }
    } catch (_: java.io.IOException) {
      null
    }
    return jpeg(bitmap, longest)
  }

  private fun jpeg(bitmap: Bitmap?, side: Int): String {
    if (bitmap == null) throw DeskRefusal("Your phone can’t show that one")
    return try {
      val jpeg = ByteArrayOutputStream()
      bitmap.compress(Bitmap.CompressFormat.JPEG, if (side > THUMB) 92 else 80, jpeg)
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

  companion object {
    /** Whether this phone has a bin for photos. */
    val BIN = Build.VERSION.SDK_INT >= 30
  }
}
