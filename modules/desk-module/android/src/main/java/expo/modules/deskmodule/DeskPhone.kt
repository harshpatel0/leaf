package expo.modules.deskmodule

import android.app.Activity
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.PersistableBundle
import android.os.PowerManager
import android.os.StatFs
import android.view.ViewTreeObserver
import java.lang.ref.WeakReference

/** Our own copies are marked with this, so what came from a computer isn't sent back to it. */
internal const val FROM_DESK = "LeafDesk"

/** ClipDescription.EXTRA_IS_SENSITIVE, which only newer Androids name. */
private const val SENSITIVE = "android.content.extra.IS_SENSITIVE"

/** Longer than anyone means to paste into another device. */
private const val LONGEST_COPY = 100_000

/**
 * How the phone is doing, and what's copied on it, while a computer is there to be told. Nothing here runs or listens
 * otherwise. Everything happens on the main thread.
 */
class DeskPhone(private val context: Context, private val onStatus: (Map<String, Any?>) -> Unit, private val onCopied: (String) -> Unit) {
  private val main = Handler(Looper.getMainLooper())
  private val connectivity = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
  private val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

  private var watching = false
  private var sharing = false
  private var told: Map<String, Any?>? = null
  private var network = "none"

  /** The last copy dealt with, by when it was made: reading one makes Android say so, and once is enough. */
  private var lastCopy = 0L
  private var focused = WeakReference<Activity>(null)

  // The battery broadcast is one Android keeps, so it comes at once with how things are.
  private val changes = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = tell()
  }

  private val networks = object : ConnectivityManager.NetworkCallback() {
    override fun onCapabilitiesChanged(changed: Network, has: NetworkCapabilities) {
      main.post {
        network = when {
          has.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
          has.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "mobile"
          else -> "other"
        }
        tell()
      }
    }

    override fun onLost(lost: Network) {
      main.post {
        network = "none"
        tell()
      }
    }
  }

  private val copies = ClipboardManager.OnPrimaryClipChangedListener { readCopy() }
  private val focus = ViewTreeObserver.OnWindowFocusChangeListener { if (it) readCopy() }

  fun watch(on: Boolean) = main.post {
    if (on == watching) return@post
    watching = on
    told = null
    if (on) {
      val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED).apply {
        addAction(AudioManager.RINGER_MODE_CHANGED_ACTION)
        addAction(NotificationManager.ACTION_INTERRUPTION_FILTER_CHANGED)
        addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED)
      }
      // All of these come from the system itself, which reaches a receiver no app can.
      if (android.os.Build.VERSION.SDK_INT >= 33) context.registerReceiver(changes, filter, Context.RECEIVER_NOT_EXPORTED)
      else context.registerReceiver(changes, filter)
      connectivity.registerDefaultNetworkCallback(networks)
    } else {
      context.unregisterReceiver(changes)
      connectivity.unregisterNetworkCallback(networks)
    }
  }

  /** Android lets an app see what's copied only while it's in front, so that's when this looks. */
  fun shareCopies(on: Boolean, activity: Activity?) = main.post {
    if (on != sharing) {
      sharing = on
      if (on) {
        // What was copied before sharing was switched on isn't sent.
        lastCopy = clipboard.primaryClipDescription?.timestamp ?: System.currentTimeMillis()
        clipboard.addPrimaryClipChangedListener(copies)
      } else {
        clipboard.removePrimaryClipChangedListener(copies)
      }
    }
    follow(if (on) activity else null)
  }

  /** Leaf's window was made again (a new theme, say). */
  fun opened(activity: Activity?) = main.post { if (sharing) follow(activity) }

  private fun follow(activity: Activity?) {
    val before = focused.get()
    if (before === activity) return
    before?.window?.decorView?.viewTreeObserver?.takeIf { it.isAlive }?.removeOnWindowFocusChangeListener(focus)
    activity?.window?.decorView?.viewTreeObserver?.addOnWindowFocusChangeListener(focus)
    focused = WeakReference(activity)
  }

  private fun readCopy() {
    if (!sharing) return
    // Null while Leaf isn't in front.
    val about = clipboard.primaryClipDescription ?: return
    if (about.timestamp <= lastCopy) return
    lastCopy = about.timestamp
    // Marked as secret by a password manager: it stays here.
    if (about.label == FROM_DESK || about.extras?.getBoolean(SENSITIVE) == true) return
    if (!about.hasMimeType(ClipDescription.MIMETYPE_TEXT_PLAIN) && !about.hasMimeType(ClipDescription.MIMETYPE_TEXT_HTML)) return
    val text = clipboard.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.text?.toString()
    if (!text.isNullOrEmpty() && text.length <= LONGEST_COPY) onCopied(text)
  }

  /** `secret`: Android hides it when it shows what was copied. */
  fun copy(text: String, secret: Boolean) = main.post {
    if (text.length > LONGEST_COPY) return@post
    val clip = ClipData.newPlainText(FROM_DESK, text)
    if (secret) clip.description.extras = PersistableBundle().apply { putBoolean(SENSITIVE, true) }
    clipboard.setPrimaryClip(clip)
  }

  /** To five minutes: it's a guess, and one that keeps changing. */
  private fun minutesToFull(): Int? {
    if (android.os.Build.VERSION.SDK_INT < 28) return null
    val left = (context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager).computeChargeTimeRemaining()
    return if (left <= 0) null else maxOf(5, Math.round(left / 300_000.0).toInt() * 5)
  }

  private fun tell() {
    if (!watching) return
    val battery = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
    val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
    val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
    val plugged = battery?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0
    val ringer = (context.getSystemService(Context.AUDIO_SERVICE) as AudioManager).ringerMode
    val quiet = (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).currentInterruptionFilter
    val space = StatFs(Environment.getDataDirectory().path)
    val now = mapOf(
      "battery" to if (level < 0 || scale <= 0) null else level * 100 / scale,
      "charging" to (plugged != 0),
      "charger" to when (plugged) {
        0 -> null
        BatteryManager.BATTERY_PLUGGED_WIRELESS -> "wireless"
        else -> "cable"
      },
      "minutesToFull" to if (plugged == 0 || level >= scale) null else minutesToFull(),
      "batterySaver" to (context.getSystemService(Context.POWER_SERVICE) as PowerManager).isPowerSaveMode,
      "network" to network,
      "ringer" to when (ringer) {
        AudioManager.RINGER_MODE_SILENT -> "silent"
        AudioManager.RINGER_MODE_VIBRATE -> "vibrate"
        else -> "on"
      },
      "doNotDisturb" to (quiet > NotificationManager.INTERRUPTION_FILTER_ALL),
      // To the tenth of a GB: free space changes all the time, and isn't news.
      "freeGb" to space.availableBytes / 100_000_000 / 10.0,
    )
    // The battery's broadcast comes for its temperature too.
    if (now == told) return
    told = now
    onStatus(now)
  }
}
