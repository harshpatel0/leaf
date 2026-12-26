package expo.modules.deskmodule

import android.content.Context
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.util.Base64
import android.webkit.MimeTypeMap
import org.json.JSONArray
import org.json.JSONObject
import java.io.Closeable
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** What a computer has to be allowed for each. */
private const val PHOTOS = "photos"
private const val FILES = "files"
private const val ORGANISE = "organise"
private const val CLIPBOARD = "clipboard"

/** Of a video at a time. LeafDesk asks for no more (scheme.rs). */
private const val PART = 1024 * 1024
private const val RECENT = 40
/** For Android to list a new photo. */
private const val LISTED_S = 5L

/** Of a picture over Bluetooth, in base64: an app's icon, not a wallpaper. */
private const val SLOW_MOST = 40_000

/** Pictures any computer can show as they are. */
private val SHOWN = setOf("image/jpeg", "image/png", "image/webp", "image/gif", "image/bmp", "image/x-ms-bmp")

private const val SAID_AGAIN_NS = 5_000_000_000L

/**
 * One connected computer's use of the phone's photos and files. Done here and not in JS: files are big, and Android rests
 * JS while Leaf is behind another app. `fast`: it's connected in a way that's up to it. `may` is what the computer is allowed right now, asked each time. `confirm` asks you on the
 * phone unless you've said yes already, which is what `sure` is for finding out. `doing` hears what it did, for you to see.
 */
class DeskShare(private val context: Context, private val line: DeskLine, private val fast: () -> Boolean, private val may: () -> List<String>, private val sure: () -> Boolean, private val confirm: () -> Unit, private val doing: (String, Int) -> Unit, moves: DeskMoves) : Closeable {
  private val photos = DeskPhotos(context)
  private val folder = DeskFolder(Environment.getExternalStorageDirectory()) { files ->
    // So galleries and file apps know at once.
    MediaScannerConnection.scanFile(context, files.map { it.path }.toTypedArray(), null, null)
  }
  private val worker = Executors.newFixedThreadPool(3)

  /** Questions answered here. A new one is a line here, and its types in `DeskQuestions` in src/desk/format.ts. */
  private val answers: Map<String, (JSONObject) -> Any> = mapOf(
    "ready" to { _ -> sure() },
    "photos" to { asked -> allow(PHOTOS); photos.list(asked.optString("before").ifEmpty { null }, asked.optString("album").ifEmpty { null }) },
    "albums" to { _ -> allow(PHOTOS); photos.albums() },
    "picture" to { asked ->
      if (asked.has("photo")) {
        allow(PHOTOS)
        photos.picture(asked.optString("photo"), asked.optInt("size"))
      } else {
        allow(FILES)
        val file = folder.seek(asked.optString("path"))
        photos.pictureOf(file, typeOf(file.name), asked.optInt("size"))
      }
    },
    "folder" to { asked -> allow(FILES, small = true); folder.list(asked.optString("path")) },
    "recent" to { _ -> allow(FILES, small = true); recent() },
    "change" to { asked -> allow(ORGANISE, small = true); allow(FILES, small = true); change(asked) },
    "addToAlbum" to { asked -> allow(ORGANISE); allow(PHOTOS); addToAlbum(asked) },
    "deletePhotos" to { asked -> allow(ORGANISE); allow(PHOTOS); deletePhotos(asked) },
    "copies" to { _ -> allow(PHOTOS); photos.copies { worker.isShutdown } },
    "part" to { asked -> part(asked) },
    // Leaf's own, so not a matter of files: see DeskPictures.
    "image" to { asked -> pictures.read(asked.optString("uri"), asked.optInt("size")).also { if (it.optString("data").length > SLOW_MOST) hurry() } },
  )

  private val pictures = DeskPictures(context)

  /** Files Android has listed lately that aren't photos or videos, which have their own place. */
  private fun recent(): JSONArray {
    val shown = photos.recentFiles().mapNotNull { file -> folder.describe(file) }
    return JSONArray(shown.take(RECENT))
  }

  /** Moving files about. Gives where they are now. */
  private fun change(asked: JSONObject): JSONArray {
    val paths = asked.optJSONArray("paths")?.let { given -> List(given.length()) { given.getString(it) } }.orEmpty()
    val (path, name, to) = listOf("path", "name", "to").map { asked.optString(it) }
    return JSONArray(when (asked.optString("do")) {
      "folder" -> listOf(folder.makeFolder(path, name))
      "rename" -> listOf(folder.rename(path, name))
      "move" -> folder.move(paths, to)
      "copy" -> folder.copy(paths, to)
      "delete" -> folder.delete(paths).let { emptyList<String>() }
      else -> throw DeskRefusal("Update Leaf to do that")
    })
  }

  /** Into the bin, or for good on a phone without one: LeafDesk says which before it asks. Gives how many. */
  private fun deletePhotos(asked: JSONObject): Int {
    val given = asked.getJSONArray("photos")
    val ids = List(given.length()) { given.getString(it) }
    for (id in ids) if (!photos.bin(id)) folder.delete(listOf(folder.pathTo(photos.fileOf(id))))
    return ids.size
  }

  /** Gives how many it copied. Those in the album already are left alone. */
  private fun addToAlbum(asked: JSONObject): Int {
    val given = asked.getJSONArray("photos")
    val album = photos.folderOf(asked.getString("album"))
    val files = List(given.length()) { photos.fileOf(given.getString(it)) }.filter { it.parentFile != album }
    if (files.isEmpty()) return 0
    val made = folder.copy(files.map(folder::pathTo), folder.pathTo(album))
    // Until Android has listed them, the album doesn't have them.
    val listed = CountDownLatch(made.size)
    MediaScannerConnection.scanFile(context, made.map { folder.seek(it).path }.toTypedArray(), null) { _, _ -> listed.countDown() }
    listed.await(LISTED_S, TimeUnit.SECONDS)
    return made.size
  }

  /** Part of a video or sound, for playing it from here, or of a picture (`still`) to show as it is. */
  private fun part(asked: JSONObject): JSONObject {
    val from = asked.optLong("from").coerceAtLeast(0)
    val length = asked.optInt("length").coerceIn(1, PART)
    val (type, source) = if (asked.has("photo")) {
      allow(PHOTOS)
      photos.seek(asked.getString("photo"))
    } else {
      allow(FILES)
      folder.seek(asked.optString("path")).let { typeOf(it.name) to it.inputStream() }
    }
    return source.use {
      if (asked.optBoolean("still")) {
        if (type !in SHOWN) throw DeskRefusal("That kind of picture has to be changed first")
      } else if (type?.startsWith("video/") != true && type?.startsWith("audio/") != true) {
        throw DeskRefusal("That isn’t something to play")
      }
      val size = it.channel.size()
      val bytes = ByteArray(minOf(length.toLong(), (size - from).coerceAtLeast(0)).toInt())
      it.channel.position(from)
      var read = 0
      while (read < bytes.size) read += it.read(bytes, read, bytes.size - read).also { n -> if (n < 0) throw DeskRefusal("That file changed on your phone") }
      JSONObject().put("type", type).put("size", size).put("data", Base64.encodeToString(bytes, Base64.NO_WRAP))
    }
  }

  private fun typeOf(name: String): String? = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase())

  private val copies = DeskCopies(context)

  private val store = object : DeskStore {
    override fun open(asked: JSONObject): DeskStore.Source =
      if (asked.has("photo")) {
        allow(PHOTOS)
        photos.open(asked.getString("photo"))
      } else {
        allow(FILES)
        folder.open(asked.optString("path"))
      }

    override fun create(asked: JSONObject): DeskStore.Sink {
      if (asked.optString("t") == "picture") {
        hurry()
        if (CLIPBOARD !in may()) throw DeskRefusal(NOT_ALLOWED)
        return copies.create(asked) { doing("picture", 1) }
      }
      allow(FILES)
      return folder.create(asked.optString("folder", DeskFolder.DOWNLOADS), asked.optString("name"), asked.optLong("size"))
    }
  }

  private val transfers = DeskTransfers(store, line, moves)

  private fun hurry() {
    if (!fast()) throw DeskRefusal("That’s too much for Bluetooth. It needs WiFi, WiFi Direct or a cable")
  }

  /** `small`: names and dates and so on, which Bluetooth is up to. */
  private fun allow(permission: String, small: Boolean = false) {
    if (!small) hurry()
    if (permission !in may()) throw DeskRefusal(NOT_ALLOWED)
    if (Build.VERSION.SDK_INT >= 30 && !Environment.isExternalStorageManager()) {
      throw DeskRefusal("Leaf can’t see your files yet. Allow it on your phone, in Leaf’s settings under LeafDesk")
    }
    confirm()
  }

  /** When each was last said: looking through photos is a question for every one of them. */
  private val said = ConcurrentHashMap<String, Long>()

  /** What was just done, for At a Glance. */
  private fun say(asked: JSONObject) {
    val (what, count) = when (asked.optString("what")) {
      "photos", "albums", "copies" -> "photos" to 0
      "picture" -> (if (asked.has("photo")) "photos" else "files") to 0
      "folder", "recent" -> "files" to 0
      "part" -> (if (!asked.optBoolean("still")) "play" else if (asked.has("photo")) "photos" else "files") to 0
      "change" -> asked.optString("do") to (asked.optJSONArray("paths")?.length() ?: 1)
      "deletePhotos" -> "deletePhotos" to (asked.optJSONArray("photos")?.length() ?: 1)
      "addToAlbum" -> "album" to (asked.optJSONArray("photos")?.length() ?: 1)
      else -> return
    }
    // What changes something is always said.
    if (count == 0) {
      val now = System.nanoTime()
      if (now - (said[what] ?: (now - SAID_AGAIN_NS)) < SAID_AGAIN_NS) return
      said[what] = now
    }
    doing(what, count)
  }

  /** False when the message is about something else. */
  fun heard(message: JSONObject): Boolean {
    if (message.optString("t") != "ask") return transfers.heard(message)
    val answer = answers[message.optString("what")] ?: return false
    worker.execute {
      val reply = JSONObject().put("t", "reply").put("id", message.optString("id"))
      try {
        reply.put("ok", true).put("value", answer(message))
        say(message)
      } catch (e: DeskRefusal) {
        reply.put("ok", false).put("message", e.message)
      } catch (_: Exception) {
        reply.put("ok", false).put("message", "Your phone couldn’t do that")
      }
      line.say(reply)
    }
    return true
  }

  fun piece(transfer: Int, bytes: ByteArray) = transfers.piece(transfer, bytes)

  override fun close() {
    worker.shutdown()
    transfers.close()
  }

  companion object {
    private const val NOT_ALLOWED = "This computer isn’t allowed to do that. You can change it in Leaf’s settings, under LeafDesk"
    val PERMISSIONS = listOf(PHOTOS, FILES)
  }
}
