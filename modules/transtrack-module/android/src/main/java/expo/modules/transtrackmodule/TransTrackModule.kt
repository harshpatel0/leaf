package expo.modules.transtrackmodule

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.net.Uri
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private const val PACKAGE = "com.harshpatel.transtrack"
private const val AUTHORITY = "com.harshpatel.transtrack.feed"
private const val EVENT_CHANGED = "onFeedChanged"

/**
 * Reads the feed the TransTrack app shares with Leaf: a content provider that answers with one row holding one column of JSON.
 * Android starts TransTrack's process to answer if it isn't running. What the JSON means is up to JS (src/transtrack/feed.ts).
 */
class TransTrackModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val root: Uri = Uri.parse("content://$AUTHORITY")
  private val lock = Any()
  private var listening = false
  private var observer: ContentObserver? = null

  override fun definition() = ModuleDefinition {
    Name("TransTrackModule")

    Events(EVENT_CHANGED)

    OnStartObserving {
      synchronized(lock) { listening = true }
      observe()
    }

    OnStopObserving { stopObserving() }

    OnDestroy { stopObserving() }

    // Off the modules' shared queue: starting the other app's process can take a moment.
    AsyncFunction("read") Coroutine { path: String ->
      withContext(Dispatchers.IO) { read(path) }
    }

    AsyncFunction("act") Coroutine { action: String, id: String ->
      withContext(Dispatchers.IO) { act(action, id) }
    }

    Function("open") { link: String? ->
      val intent = if (link == null) {
        context.packageManager.getLaunchIntentForPackage(PACKAGE)
      } else {
        // Only ever TransTrack, whatever else claims the scheme.
        Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(PACKAGE)
      }
      try {
        if (intent == null) {
          false
        } else {
          context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
          true
        }
      } catch (_: Exception) {
        false
      }
    }
  }

  private fun result(state: String, json: String? = null): Map<String, Any?> = mapOf("state" to state, "json" to json)

  /** Null when the feed is there and really TransTrack's (its package, signed with Leaf's own key); else what's wrong. */
  private fun problem(): String? {
    val packages = context.packageManager
    try {
      packages.getPackageInfo(PACKAGE, 0)
    } catch (_: PackageManager.NameNotFoundException) {
      return "missing"
    }
    if (packages.checkSignatures(context.packageName, PACKAGE) != PackageManager.SIGNATURE_MATCH) return "refused"
    val provider = packages.resolveContentProvider(AUTHORITY, 0) ?: return "old"
    return if (provider.packageName == PACKAGE) null else "refused"
  }

  private fun read(path: String): Map<String, Any?> {
    try {
      problem()?.let { return result(it) }
      // TransTrack may have been installed or updated since listening began.
      observe()
      // Unstable: if TransTrack's process dies while answering, Android would otherwise take Leaf down with it.
      val client = context.contentResolver.acquireUnstableContentProviderClient(AUTHORITY) ?: return result("failed")
      client.use {
        it.query(Uri.parse("content://$AUTHORITY/$path"), null, null, null, null)?.use { cursor ->
          if (cursor.moveToFirst()) return result("ok", cursor.getString(0))
        }
      }
      return result("failed")
    } catch (_: SecurityException) {
      return result("refused")
    } catch (_: Exception) {
      return result("failed")
    }
  }

  /** Asks TransTrack to do something. A TransTrack from before it took actions has no answer: `old`. */
  private fun act(action: String, id: String): Map<String, Any?> {
    try {
      problem()?.let { return result(it) }
      val client = context.contentResolver.acquireUnstableContentProviderClient(AUTHORITY) ?: return result("failed")
      val json = client.use { it.call(action, id, null)?.getString("json") }
      return if (json == null) result("old") else result("ok", json)
    } catch (_: UnsupportedOperationException) {
      return result("old")
    } catch (_: SecurityException) {
      return result("refused")
    } catch (_: Exception) {
      return result("failed")
    }
  }

  /** Listens for changes anywhere in the feed, once, while JS is listening. Android refuses this for a provider that isn't there. */
  private fun observe() = synchronized(lock) {
    if (!listening || observer != null || problem() != null) return@synchronized
    val next = object : ContentObserver(Handler(Looper.getMainLooper())) {
      override fun onChange(selfChange: Boolean) {
        sendEvent(EVENT_CHANGED)
      }
    }
    try {
      context.contentResolver.registerContentObserver(root, true, next)
      observer = next
    } catch (_: SecurityException) {
      // Tried again on the next read.
    }
  }

  private fun stopObserving() = synchronized(lock) {
    listening = false
    observer?.let { appContext.reactContext?.contentResolver?.unregisterContentObserver(it) }
    observer = null
  }
}
