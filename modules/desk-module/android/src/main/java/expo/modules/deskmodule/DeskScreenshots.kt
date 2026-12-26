package expo.modules.deskmodule

import android.content.Context
import android.database.ContentObserver
import android.net.Uri
import android.os.Handler
import android.os.HandlerThread
import android.provider.MediaStore

/** A screenshot is several changes: it's made, written, and then there for others to see. */
private const val SETTLE_MS = 250L

/** Says when there's a new screenshot, by watching the photos on the phone. Nothing is said without permission to see them. */
class DeskScreenshots(private val context: Context, private val taken: () -> Unit) {
  private val photos = DeskPhotos(context)
  private var thread: HandlerThread? = null
  private var observer: ContentObserver? = null

  @Synchronized
  fun watch(on: Boolean) {
    if (on == (observer != null)) return
    if (!on) {
      observer?.let(context.contentResolver::unregisterContentObserver)
      thread?.quitSafely()
      observer = null
      thread = null
      return
    }
    val own = HandlerThread("leafdesk-screenshots").also { it.start() }
    val handler = Handler(own.looper)
    val since = System.currentTimeMillis()
    var last: Any? = null
    val look = Runnable {
      val now = newest(since) ?: return@Runnable
      if (now != last) {
        last = now
        taken()
      }
    }
    val watcher = object : ContentObserver(handler) {
      override fun onChange(selfChange: Boolean, uri: Uri?) {
        handler.removeCallbacks(look)
        handler.postDelayed(look, SETTLE_MS)
      }
    }
    context.contentResolver.registerContentObserver(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, true, watcher)
    thread = own
    observer = watcher
  }

  private fun newest(since: Long): Any? =
    try {
      photos.screenshot(since)?.get("id")
    } catch (_: RuntimeException) {
      null
    }
}
