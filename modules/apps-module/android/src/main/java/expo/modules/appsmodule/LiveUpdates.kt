package expo.modules.appsmodule

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Leaf's own live notifications - a running timer or stopwatch, a flight in
 * the air, a game being played - mirrored from Root cards. Ongoing and silent;
 * on Android 16+ they ask to be promoted to Live Updates (the status-bar chip
 * and lock-screen/Now bar spot). Clocks tick on their own via the system
 * chronometer, so nothing needs to post every second.
 */
object LiveUpdates {
  private const val CHANNEL = "leaf-live"
  /** Every live notification shares this id; its tag (the card id) tells them apart. */
  private const val NOTIFICATION_ID = 7301

  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = manager(context)
    if (nm.getNotificationChannel(CHANNEL) != null) return
    nm.createNotificationChannel(
      NotificationChannel(CHANNEL, "Live activity", NotificationManager.IMPORTANCE_DEFAULT).apply {
        description = "Timers, stopwatches, flights and games running on Root"
        setSound(null, null)
        enableVibration(false)
        setShowBadge(false)
      },
    )
  }

  private fun iconFor(kind: String?): Int =
    when (kind) {
      "timer", "stopwatch" -> R.drawable.leaf_live_timer
      "flight" -> R.drawable.leaf_live_flight
      "sports" -> R.drawable.leaf_live_sports
      "commute" -> R.drawable.leaf_live_commute
      else -> R.drawable.leaf_live_leaf
    }

  private fun openLeaf(context: Context, tag: String): PendingIntent {
    // Back to Leaf as the home screen - the ordinary app-open route made a second copy of it.
    val intent = Intent(Intent.ACTION_MAIN)
      .addCategory(Intent.CATEGORY_HOME)
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      .putExtra("leafCard", tag)
    return PendingIntent.getActivity(
      context,
      tag.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  fun post(context: Context, tag: String, spec: Map<String, Any?>) {
    ensureChannel(context)
    val builder =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, CHANNEL)
      else @Suppress("DEPRECATION") Notification.Builder(context)
    val kind = spec["kind"] as? String
    builder
      .setSmallIcon(iconFor(kind))
      .setContentTitle(spec["title"] as? String ?: "Leaf")
      .setContentText(spec["text"] as? String)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setContentIntent(openLeaf(context, tag))
      .setCategory(
        when (kind) {
          "timer", "stopwatch" -> Notification.CATEGORY_STOPWATCH
          "flight", "commute" -> Notification.CATEGORY_TRANSPORT
          else -> Notification.CATEGORY_STATUS
        },
      )
    (spec["subText"] as? String)?.let { builder.setSubText(it) }
    (spec["color"] as? Double)?.let { builder.setColor(it.toLong().toInt()) }

    // A clock the system ticks: counting down to `chronoBase` (timer, landing) or up from it (stopwatch).
    (spec["chronoBase"] as? Double)?.let { base ->
      builder.setWhen(base.toLong()).setShowWhen(true).setUsesChronometer(true)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) builder.setChronometerCountDown(spec["countDown"] == true)
    }
    (spec["progress"] as? Double)?.let { p ->
      builder.setProgress(1000, (p.coerceIn(0.0, 1.0) * 1000).toInt(), false)
    }
    // Gone by itself when it's over (a timer ringing), even if Leaf isn't running then.
    (spec["timeoutAt"] as? Double)?.let { at ->
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        builder.setTimeoutAfter((at.toLong() - System.currentTimeMillis()).coerceAtLeast(1000))
      }
    }

    if (Build.VERSION.SDK_INT >= 36) {
      // Ask for promotion to a Live Update; the chip text is what the status bar shows.
      builder.extras.putBoolean("android.requestPromotedOngoing", true)
      (spec["chip"] as? String)?.let { chip ->
        try {
          Notification.Builder::class.java.getMethod("setShortCriticalText", String::class.java).invoke(builder, chip)
        } catch (_: Exception) {
        }
      }
    }

    manager(context).notify(tag, NOTIFICATION_ID, builder.build())
  }

  fun cancel(context: Context, tag: String) {
    manager(context).cancel(tag, NOTIFICATION_ID)
  }

  /** Clears live notifications for cards that no longer need one (e.g. left over from before a restart). */
  fun cancelAllExcept(context: Context, keep: List<String>) {
    val nm = manager(context)
    for (sbn in nm.activeNotifications) {
      if (sbn.id == NOTIFICATION_ID && sbn.tag != null && sbn.tag !in keep) nm.cancel(sbn.tag, NOTIFICATION_ID)
    }
  }
}
