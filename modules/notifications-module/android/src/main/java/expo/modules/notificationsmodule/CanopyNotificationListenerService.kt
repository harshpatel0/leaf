package expo.modules.notificationsmodule

import android.app.Notification
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.util.concurrent.CopyOnWriteArraySet

data class ActiveNotification(
  val key: String,
  val packageName: String,
  val title: String?,
  val text: String?,
  val subText: String?,
  val postTime: Long,
  val isOngoing: Boolean,
  val category: String?,
  /** Legacy (API 14+) percent-based progress - most apps still use this. */
  val progress: Int?,
  val progressMax: Int?,
  val progressIndeterminate: Boolean,
  /**
   * Best-effort, forward-compatible capture of Android 16's Notification.ProgressStyle
   * ("Live Updates") extras, as strings. Provisional until verified on-device.
   */
  val liveUpdateExtras: Map<String, String>,
  /** The expanded (BigTextStyle) text, when there is one. */
  val bigText: String? = null,
  /** A bundle's summary notification; its children are separate entries. */
  val isGroupSummary: Boolean = false,
)

/**
 * Bound by the system once the user grants Notification Access. Keeps the
 * current notifications (by key, so their PendingIntents can be fired later)
 * and tells NotificationsModule whenever they change, which forwards it to JS.
 * Being an enabled listener is also what lets Canopy read media sessions.
 */
class CanopyNotificationListenerService : NotificationListenerService() {
  override fun onListenerConnected() {
    super.onListenerConnected()
    instance = this
    syncSnapshot()
  }

  override fun onListenerDisconnected() {
    super.onListenerDisconnected()
    if (instance === this) instance = null
  }

  override fun onNotificationPosted(sbn: StatusBarNotification) {
    syncSnapshot()
  }

  override fun onNotificationRemoved(sbn: StatusBarNotification) {
    syncSnapshot()
  }

  private fun syncSnapshot() {
    val active = try {
      activeNotifications
    } catch (e: Exception) {
      null
    } ?: return

    byKey = active.associateBy { it.key }
    snapshot = active.map { it.toActiveNotification() }
    listeners.forEach { it() }
  }

  companion object {
    @Volatile
    private var instance: CanopyNotificationListenerService? = null

    @Volatile
    var snapshot: List<ActiveNotification> = emptyList()
      private set

    /** Current notifications by key - the live objects, for firing their intents. */
    @Volatile
    var byKey: Map<String, StatusBarNotification> = emptyMap()
      private set

    /** Called (on the listener's thread) after every change. */
    val listeners = CopyOnWriteArraySet<() -> Unit>()

    fun isConnected(): Boolean = instance != null

    /** Clear one notification from the shade. */
    fun cancel(key: String): Boolean = try {
      instance?.cancelNotification(key)
      instance != null
    } catch (e: Exception) {
      false
    }
  }
}

private const val ANDROID_16_SDK_INT = 36

private fun StatusBarNotification.toActiveNotification(): ActiveNotification {
  val extras = notification.extras
  val hasProgress = extras.containsKey(Notification.EXTRA_PROGRESS)

  return ActiveNotification(
    key = key,
    packageName = packageName,
    title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString(),
    text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString(),
    subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString(),
    postTime = postTime,
    isOngoing = isOngoing,
    category = notification.category,
    progress = if (hasProgress) extras.getInt(Notification.EXTRA_PROGRESS) else null,
    progressMax = if (hasProgress) extras.getInt(Notification.EXTRA_PROGRESS_MAX) else null,
    progressIndeterminate = extras.getBoolean(Notification.EXTRA_PROGRESS_INDETERMINATE, false),
    liveUpdateExtras = if (Build.VERSION.SDK_INT >= ANDROID_16_SDK_INT) extractLiveUpdateExtras(extras) else emptyMap(),
    bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString(),
    isGroupSummary = (notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0,
  )
}

@Suppress("DEPRECATION")
private fun extractLiveUpdateExtras(extras: android.os.Bundle): Map<String, String> =
  try {
    extras.keySet()
      .filter { it.contains("progress", ignoreCase = true) }
      .associateWith { key -> extras.get(key)?.toString() ?: "" }
  } catch (e: Exception) {
    emptyMap()
  }
