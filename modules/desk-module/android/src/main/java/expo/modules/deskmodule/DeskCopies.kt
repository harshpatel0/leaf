package expo.modules.deskmodule

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.BitmapFactory
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.UUID

/** Our own, as an app can have only one of each kind. Other apps can read only what was pasted into them. */
class DeskCopiesProvider : FileProvider()

/** Pictures copied on a computer, on their way to the phone's clipboard. They're in Leaf's own cache, for the app you paste into to read. */
class DeskCopies(private val context: Context) {
  private val folder = File(context.cacheDir, "leafdesk-copied")

  /** Throws DeskRefusal when it won't. `copied` hears when it's on the clipboard. */
  fun create(asked: JSONObject, copied: () -> Unit): DeskStore.Sink {
    if (asked.optLong("size") !in 1..BIGGEST) throw DeskRefusal("That picture is too big to copy")
    folder.mkdirs()
    // The last few stay: an app may still be reading the one it was given.
    folder.listFiles().orEmpty().sortedByDescending { it.lastModified() }.drop(KEPT).forEach { it.delete() }
    val file = File(folder, "${UUID.randomUUID()}.png")
    return object : DeskStore.Sink {
      override val stream = file.outputStream()

      override fun keep() {
        val about = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, about)
        if (about.outMimeType != "image/png") throw IOException("not a picture")
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.leafdesk.copied", file)
        // Here and now, not on the main thread later: the computer may paste as soon as it hears this is saved.
        (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newUri(context.contentResolver, FROM_DESK, uri))
        copied()
      }

      override fun drop() {
        stream.close()
        file.delete()
      }
    }
  }

  private companion object {
    /** LeafDesk sends no more either (copies.rs). */
    const val BIGGEST = 25L * 1024 * 1024
    const val KEPT = 3
  }
}
