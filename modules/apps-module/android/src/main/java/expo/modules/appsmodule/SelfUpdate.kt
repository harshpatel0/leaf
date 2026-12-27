package expo.modules.appsmodule

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import androidx.core.content.ContextCompat
import java.io.File

/** Long enough to be back from picking a photo or allowing something, which also count as leaving Leaf. */
private const val AWAY_MS = 15_000L
/** By then a phone that's being locked is. */
private const val LOCKED_MS = 1_500L

/**
 * Installs a newer Leaf over this one. Android only takes it if it's signed with the same key. From Android 12 an app may update itself without
 * being asked about, so it can wait until you're in another app. Android can still want to ask, and then `heard` is told "asks".
 *
 * Never while Leaf is what's on the screen, or what a locked phone would unlock to: Android puts the phone's other home app up while this one is being
 * replaced, and leaves it there.
 */
class SelfUpdate(private val heard: (String) -> Unit) {
  private val main = Handler(Looper.getMainLooper())
  private var waiting: Int? = null
  private var receiver: BroadcastReceiver? = null

  /** Gives Android the APK, to be installed later. Not on the main thread. */
  fun stage(context: Context, file: File): Int {
    val installer = context.packageManager.packageInstaller
    // Any that never went in.
    installer.mySessions.forEach { runCatching { installer.abandonSession(it.sessionId) } }
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setAppPackageName(context.packageName)
    params.setSize(file.length())
    if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
    val id = installer.createSession(params)
    installer.openSession(id).use { session ->
      session.openWrite("Leaf.apk", 0, file.length()).use { out ->
        file.inputStream().use { it.copyTo(out, 1 shl 16) }
        session.fsync(out)
      }
    }
    return id
  }

  /** Installs it once you've been in another app for a little while. */
  fun whenAway(id: Int) = main.post { waiting = id }

  /** `shown`: whether Leaf can still be seen, as behind something small of Android's. */
  fun left(context: Context, shown: () -> Boolean) {
    val id = waiting ?: return
    val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
    back()
    main.postDelayed({
      if (power.isInteractive) main.postDelayed({ if (!shown()) install(context, id, null) }, AWAY_MS)
    }, LOCKED_MS)
  }

  fun back() = main.removeCallbacksAndMessages(null)

  /** Installs it now. `over`: where Android may ask, as it's about to. */
  fun install(context: Context, id: Int, over: Activity?) {
    waiting = null
    back()
    val app = context.applicationContext
    val action = "${app.packageName}.UPDATE_SAID"
    receiver?.let { runCatching { app.unregisterReceiver(it) } }
    receiver = object : BroadcastReceiver() {
      override fun onReceive(c: Context, intent: Intent) = said(intent, over)
    }
    ContextCompat.registerReceiver(app, receiver, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
    // Android fills in what happened, so it has to be able to change it. Only Leaf can hear it.
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
    val tell = PendingIntent.getBroadcast(app, id, Intent(action).setPackage(app.packageName), flags)
    try {
      app.packageManager.packageInstaller.openSession(id).use { it.commit(tell.intentSender) }
    } catch (e: Exception) {
      heard("failed")
    }
  }

  /** When it goes in, this Leaf is gone before it could hear so. */
  private fun said(intent: Intent, over: Activity?) {
    when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        @Suppress("DEPRECATION") val ask = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
        // A task of its own, as Leaf's goes when Leaf is replaced.
        if (over == null || ask == null || runCatching { over.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isFailure) heard("asks")
      }
      PackageInstaller.STATUS_SUCCESS -> {}
      PackageInstaller.STATUS_FAILURE_ABORTED -> heard("stopped")
      PackageInstaller.STATUS_FAILURE_STORAGE -> heard("full")
      else -> heard("failed")
    }
  }
}
