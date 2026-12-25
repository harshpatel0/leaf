package expo.modules.deskmodule

import android.content.Context
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import org.json.JSONObject
import java.io.Closeable
import java.io.File
import java.util.concurrent.Executors

/** What a computer has to be allowed for each. */
private const val PHOTOS = "photos"
private const val FILES = "files"

/**
 * One connected computer's use of the phone's photos and files. Done here and not in JS: files are big, and Android rests
 * JS while Leaf is behind another app. `may` is what the computer is allowed right now, asked each time.
 */
class DeskShare(private val context: Context, private val line: DeskLine, private val may: () -> List<String>, private val confirm: () -> Unit) : Closeable {
  private val photos = DeskPhotos(context)
  private val folder = DeskFolder(Environment.getExternalStorageDirectory()) { file ->
    // So it shows up in galleries and file apps at once.
    MediaScannerConnection.scanFile(context, arrayOf(file.path), null, null)
  }
  private val worker = Executors.newFixedThreadPool(3)

  /** Questions answered here. A new one is a line here, and its types in `DeskQuestions` in src/desk/format.ts. */
  private val answers: Map<String, (JSONObject) -> Any> = mapOf(
    "photos" to { asked -> allow(PHOTOS); photos.list(asked.optString("before").ifEmpty { null }) },
    "picture" to { asked -> allow(PHOTOS); photos.picture(asked.optString("photo"), asked.optInt("size")) },
    "folder" to { asked -> allow(FILES); folder.list(asked.optString("path")) },
  )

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
      allow(FILES)
      return folder.create(asked.optString("folder", DeskFolder.DOWNLOADS), asked.optString("name"), asked.optLong("size"))
    }
  }

  private val transfers = DeskTransfers(store, line)

  private fun allow(permission: String) {
    if (permission !in may()) throw DeskRefusal("This computer isn’t allowed to do that. You can change it in Leaf’s settings, under LeafDesk")
    if (Build.VERSION.SDK_INT >= 30 && !Environment.isExternalStorageManager()) {
      throw DeskRefusal("Leaf can’t see your files yet. Allow it on your phone, in Leaf’s settings under LeafDesk")
    }
    confirm()
  }

  /** False when the message is about something else. */
  fun heard(message: JSONObject): Boolean {
    if (message.optString("t") != "ask") return transfers.heard(message)
    val answer = answers[message.optString("what")] ?: return false
    worker.execute {
      val reply = JSONObject().put("t", "reply").put("id", message.optString("id"))
      try {
        reply.put("ok", true).put("value", answer(message))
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
    val PERMISSIONS = listOf(PHOTOS, FILES)
  }
}
