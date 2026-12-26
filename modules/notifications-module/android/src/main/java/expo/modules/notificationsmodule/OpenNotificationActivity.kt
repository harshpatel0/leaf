package expo.modules.notificationsmodule

import android.app.Activity
import android.app.ActivityOptions
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.os.SystemClock

/**
 * Opens a notification while Leaf isn't on screen. Android only lets an app do that from something you can see, but the home app may show
 * something of its own. So this shows nothing, opens the notification as soon as the phone is unlocked, and goes.
 */
class OpenNotificationActivity : Activity() {
  private var started = 0L

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    started = savedInstanceState?.getLong(STARTED) ?: SystemClock.elapsedRealtime()
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    outState.putLong(STARTED, started)
  }

  /** Another one was asked for while this waited: it's the one you want. */
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    started = SystemClock.elapsedRealtime()
  }

  override fun onResume() {
    super.onResume()
    open()
  }

  /** Resuming can come before the lock screen is quite gone. */
  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) open()
  }

  /** You went somewhere else instead. */
  override fun onStop() {
    super.onStop()
    if (!isAway(this)) finish()
  }

  private fun open() {
    if (isFinishing || isAway(this)) return
    val key = intent.getStringExtra(KEY)
    // Long after, it would only be a surprise.
    if (key != null && SystemClock.elapsedRealtime() - started < WAITS_MS) {
      CanopyNotificationListenerService.byKey[key]?.let { sbn ->
        runCatching {
          val tap = sbn.notification.contentIntent
          if (tap == null) {
            packageManager.getLaunchIntentForPackage(sbn.packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
          } else if (Build.VERSION.SDK_INT >= 34) {
            val options = ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED)
            tap.send(this, 0, null, null, null, null, options.toBundle())
          } else {
            tap.send(this, 0, null)
          }
        }
      }
    }
    finish()
  }

  companion object {
    private const val KEY = "key"
    private const val STARTED = "started"
    private const val WAITS_MS = 10 * 60_000L

    /** Locked, or its screen is off. */
    fun isAway(context: Context): Boolean =
      (context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked ||
        !(context.getSystemService(Context.POWER_SERVICE) as PowerManager).isInteractive

    fun start(context: Context, key: String) =
      context.startActivity(Intent(context, OpenNotificationActivity::class.java).putExtra(KEY, key).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }
}
