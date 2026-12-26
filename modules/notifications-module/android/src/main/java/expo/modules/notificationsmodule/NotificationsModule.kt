package expo.modules.notificationsmodule

import android.app.ActivityOptions
import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.service.notification.StatusBarNotification
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream

private const val EVENT_NOTIFICATIONS = "onNotificationsChanged"
private const val EVENT_MEDIA = "onMediaChanged"
private const val EMIT_DEBOUNCE_MS = 150L
private const val APP_ICON_DIR = "canopy-app-icons"
private const val APP_ICON_EDGE = 192
private const val ICON_DIR = "canopy-live-icons"
private const val MSG_ICON_DIR = "canopy-message-icons"
private const val ART_DIR = "canopy-media-art"
private const val ART_MAX_EDGE = 512

/** Categories that mean "something is happening right now" - the Live card's material. */
private val LIVE_CATEGORIES = setOf(
  "navigation", "call", "stopwatch", "progress", "workout", "location_sharing", "alarm", "reminder",
)

/** Apps that post the media notification for a Cast device (a Nest Hub, a Chromecast) on the network. */
private val CAST_HOSTS = setOf("com.google.android.apps.chromecast.app", "com.google.android.gms")

/**
 * Notifications and media for Canopy, via the notification listener:
 * - badges (packages with notifications),
 * - the Live Notification card: ongoing / progress / Android 16 live-update
 *   notifications, whose tap and action buttons can be fired from here,
 * - media sessions (what's playing, with controls) - reading them requires
 *   being an enabled notification listener.
 * Changes are pushed to JS as events (debounced) instead of polled.
 */
class NotificationsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val main = Handler(Looper.getMainLooper())
  private val emitNotifications = Runnable { sendEvent(EVENT_NOTIFICATIONS, emptyMap<String, Any>()) }
  private val emitMedia = Runnable { sendEvent(EVENT_MEDIA, emptyMap<String, Any>()) }
  private val notificationListener: () -> Unit = {
    main.removeCallbacks(emitNotifications)
    main.postDelayed(emitNotifications, EMIT_DEBOUNCE_MS)
  }

  // --- media sessions ---
  private var sessionManager: MediaSessionManager? = null
  private var watchingSessions = false
  // Touched from the main looper (callbacks) and JS calls - keep it thread-safe.
  private val controllers = java.util.concurrent.ConcurrentHashMap<String, Pair<MediaController, MediaController.Callback>>()
  private val sessionsChanged = MediaSessionManager.OnActiveSessionsChangedListener { list ->
    rebindControllers(list ?: emptyList())
    if (list.isNullOrEmpty()) dropWatchIfRefused()
    queueMediaEmit()
  }

  override fun definition() = ModuleDefinition {
    Name("NotificationsModule")

    Events(EVENT_NOTIFICATIONS, EVENT_MEDIA)

    OnCreate {
      CanopyNotificationListenerService.listeners.add(notificationListener)
      SmsCodes.onChange = notificationListener
      startMediaWatch()
    }

    OnDestroy {
      CanopyNotificationListenerService.listeners.remove(notificationListener)
      if (SmsCodes.onChange === notificationListener) SmsCodes.onChange = null
      stopMediaWatch()
    }

    // Verification codes read from incoming texts (see SmsCodes): the switch, and what is still fresh.
    Function("setSmsCodes") { on: Boolean -> SmsCodes.setEnabled(context, on) }
    Function("getSmsCodes") { SmsCodes.recent(context, System.currentTimeMillis()) }

    AsyncFunction("hasNotificationAccess") {
      hasNotificationAccess()
    }

    AsyncFunction("getActiveNotifications") {
      if (!hasNotificationAccess()) return@AsyncFunction emptyList<Map<String, Any?>>()
      CanopyNotificationListenerService.snapshot.map(::notificationToMap)
    }

    // The name and icon (`file://` PNG) of an app that sends notifications but isn't one you'd open: the installed apps don't have it.
    AsyncFunction("getAppFace") { packageName: String ->
      val icon = File(File(context.cacheDir, APP_ICON_DIR).apply { mkdirs() }, "$packageName.png")
      try {
        if (!icon.exists()) {
          val drawn = drawableToBitmap(context.packageManager.getApplicationIcon(packageName), APP_ICON_EDGE)
          if (drawn != null) FileOutputStream(icon).use { drawn.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
      } catch (e: Exception) {
        // Uninstalled a moment ago, or an icon that won't draw.
      }
      mapOf("label" to appLabel(packageName), "iconUri" to if (icon.length() > 0) "file://${icon.absolutePath}" else null)
    }

    // The cheap path for a simple "does this app have a notification" badge.
    AsyncFunction("getPackagesWithNotifications") {
      if (!hasNotificationAccess()) return@AsyncFunction emptyList<String>()
      CanopyNotificationListenerService.snapshot.map { it.packageName }.distinct()
    }

    // What the Live card shows: ongoing things with a live signal (progress,
    // a running timer, a navigation / call / workout category, or promoted as
    // an Android 16 live update). Media notifications are left to the media
    // session path, which has the real controls.
    AsyncFunction("getLiveNotifications") { includeProgress: Boolean ->
      if (!hasNotificationAccess()) return@AsyncFunction emptyList<Map<String, Any?>>()
      val live = CanopyNotificationListenerService.byKey.values
        .filter { isLiveCandidate(it, includeProgress) }
        .sortedByDescending { it.postTime }
      cleanDir(ICON_DIR, live.map { iconFileName(it) }.toSet())
      live.map(::liveToMap)
    }

    // The notifications of media apps, with their own buttons (Spotify's Like) and whether the playback is on another
    // device. The Media card borrows both; the notification itself is never shown (the Live card leaves media alone).
    AsyncFunction("getMediaNotifications") {
      if (!hasNotificationAccess()) return@AsyncFunction emptyList<Map<String, Any?>>()
      CanopyNotificationListenerService.byKey.values
        .filter { it.packageName != context.packageName && it.notification.extras.containsKey(Notification.EXTRA_MEDIA_SESSION) }
        .map { sbn ->
          val n = sbn.notification
          val extras = n.extras
          mapOf(
            "key" to sbn.key,
            "packageName" to sbn.packageName,
            "title" to extras.getCharSequence(Notification.EXTRA_TITLE)?.toString(),
            "text" to extras.getCharSequence(Notification.EXTRA_TEXT)?.toString(),
            "subText" to extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString(),
            "category" to n.category,
            "remote" to isRemoteMedia(sbn),
            "actions" to (n.actions?.mapIndexedNotNull { index, action ->
              // Reply actions need text input - not offered.
              if (action.remoteInputs?.isNotEmpty() == true) null
              else mapOf("index" to index, "title" to (action.title?.toString() ?: ""))
            } ?: emptyList<Map<String, Any>>()),
          )
        }
    }

    AsyncFunction("openNotification") { key: String ->
      val sbn = CanopyNotificationListenerService.byKey[key] ?: return@AsyncFunction false
      val intent = sbn.notification.contentIntent
      if (intent != null) return@AsyncFunction sendPendingIntent(intent)
      // No tap action: open the app instead.
      val launch = context.packageManager.getLaunchIntentForPackage(sbn.packageName) ?: return@AsyncFunction false
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(launch)
      true
    }

    // Asked for from somewhere else, so Leaf may not be on screen. "waiting": it opens once the phone is unlocked.
    AsyncFunction("openNotificationFromAfar") { key: String ->
      if (CanopyNotificationListenerService.byKey[key] == null) return@AsyncFunction null
      val waiting = OpenNotificationActivity.isAway(context)
      OpenNotificationActivity.start(context, key)
      if (waiting) "waiting" else "opened"
    }

    AsyncFunction("invokeNotificationAction") { key: String, index: Int ->
      val sbn = CanopyNotificationListenerService.byKey[key] ?: return@AsyncFunction false
      val action = allActions(sbn.notification).getOrNull(index) ?: return@AsyncFunction false
      sendPendingIntent(action.actionIntent ?: return@AsyncFunction false)
    }

    // Message notifications (chats, texts) with their recent messages, avatar and the app's own buttons. Nothing is kept:
    // this is read straight from the notification shade each time.
    AsyncFunction("getMessageNotifications") {
      if (!hasNotificationAccess()) return@AsyncFunction emptyList<Map<String, Any?>>()
      val chats = CanopyNotificationListenerService.byKey.values
        .filter(::isMessageCandidate)
        .sortedBy { it.postTime }
      cleanDir(MSG_ICON_DIR, chats.map { iconFileName(it) }.toSet())
      chats.map(::messageToMap)
    }

    // Reply through the notification's own reply action (RemoteInput), the way the shade does.
    AsyncFunction("replyToNotification") { key: String, text: String ->
      val sbn = CanopyNotificationListenerService.byKey[key] ?: return@AsyncFunction false
      val action = allActions(sbn.notification).firstOrNull { it.remoteInputs?.isNotEmpty() == true } ?: return@AsyncFunction false
      val inputs = action.remoteInputs
      val fill = Intent()
      val results = Bundle()
      inputs.forEach { results.putCharSequence(it.resultKey, text) }
      RemoteInput.addResultsToIntent(inputs, fill, results)
      sendPendingIntent(action.actionIntent ?: return@AsyncFunction false, fill)
    }

    AsyncFunction("dismissNotification") { key: String ->
      CanopyNotificationListenerService.cancel(key)
    }

    AsyncFunction("getMediaSessions") {
      if (!hasNotificationAccess()) return@AsyncFunction emptyList<Map<String, Any?>>()
      if (!watchingSessions) startMediaWatch()
      val sessions = controllers.values.map { it.first }.filter { it.metadata != null }
      cleanDir(ART_DIR, sessions.map { artFileName(it) }.toSet())
      sessions
        .sortedByDescending { if (it.playbackState?.state == PlaybackState.STATE_PLAYING) 1 else 0 }
        .mapNotNull(::sessionToMap)
    }

    // A button the app put on its media session itself (Shuffle, Repeat, Like...): pressed through the session, the way
    // the system's own media controls do. `action` is the id from the session's customActions.
    AsyncFunction("mediaCustomAction") { sessionKey: String, action: String ->
      val controller = controllers[sessionKey]?.first ?: return@AsyncFunction false
      val extras = controller.playbackState?.customActions?.firstOrNull { it.action == action }?.extras
      controller.transportControls.sendCustomAction(action, extras)
      true
    }

    AsyncFunction("mediaCommand") { sessionKey: String, command: String, argument: Double? ->
      val controller = controllers[sessionKey]?.first ?: return@AsyncFunction false
      val controls = controller.transportControls
      when (command) {
        "play" -> controls.play()
        "pause" -> controls.pause()
        "toggle" -> if (controller.playbackState?.state == PlaybackState.STATE_PLAYING) controls.pause() else controls.play()
        "next" -> controls.skipToNext()
        "previous" -> controls.skipToPrevious()
        "seek" -> controls.seekTo((argument ?: 0.0).toLong())
        "open" -> controller.sessionActivity?.let { sendPendingIntent(it) } ?: openApp(controller.packageName)
        else -> return@AsyncFunction false
      }
      true
    }
  }

  /**
   * Notification access can't be requested inline - the user grants it manually in
   * Settings > Notification access, opened from JS via expo-intent-launcher.
   */
  private fun hasNotificationAccess(): Boolean {
    val enabledListeners = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
      ?: return false
    return enabledListeners.contains(context.packageName)
  }

  // ---------------------------------------------------------------- live notifications

  /** [includeProgress]: a notification with a progress bar counts even when it isn't ongoing (a finished-later download, an upload). */
  private fun isLiveCandidate(sbn: StatusBarNotification, includeProgress: Boolean): Boolean {
    if (sbn.packageName == context.packageName) return false
    if (sbn.packageName == "android" || sbn.packageName == "com.android.systemui") return false
    val n = sbn.notification
    if ((n.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return false
    val extras = n.extras
    // A cast host's control (Google Home's "Kitchen display") can have its text and no title.
    val castHost = sbn.packageName in CAST_HOSTS
    if (extras.getCharSequence(Notification.EXTRA_TITLE).isNullOrBlank() &&
      !(castHost && !extras.getCharSequence(Notification.EXTRA_TEXT).isNullOrBlank())
    ) return false
    // Media playing here is the media player's; media cast to another device
    // (a Nest Hub, a Chromecast) isn't, so it shows as a live notification.
    if (extras.containsKey(Notification.EXTRA_MEDIA_SESSION)) return isRemoteMedia(sbn)
    // The cast host's own playback control, even without a session token on it: media style, or the transport category.
    if (castHost && (n.category == Notification.CATEGORY_TRANSPORT || extras.getCharSequence(Notification.EXTRA_TEMPLATE)?.toString()?.endsWith("MediaStyle") == true)) return true

    val ongoing = (n.flags and Notification.FLAG_ONGOING_EVENT) != 0 || (n.flags and Notification.FLAG_FOREGROUND_SERVICE) != 0
    val promoted = extras.getBoolean("android.requestPromotedOngoing", false)
    val hasProgress = extras.containsKey(Notification.EXTRA_PROGRESS) &&
      (extras.getInt(Notification.EXTRA_PROGRESS_MAX) > 0 || extras.getBoolean(Notification.EXTRA_PROGRESS_INDETERMINATE))
    if (!ongoing && !promoted && !(includeProgress && hasProgress)) return false

    val timer = extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER, false)
    // A plain "X is running in the background" foreground notification has none of these.
    return promoted || hasProgress || timer || (n.category in LIVE_CATEGORIES) || progressStyle(n) != null
  }

  /**
   * A media notification for playback on another device: its session plays
   * remotely, or it comes from a cast host (Google Home, Play services) - 
   * how a Nest Hub on the same Wi-Fi shows what it's playing.
   */
  private fun isRemoteMedia(sbn: StatusBarNotification): Boolean {
    if (sbn.packageName in CAST_HOSTS) return true
    val extras = sbn.notification.extras
    val token = try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        extras.getParcelable(Notification.EXTRA_MEDIA_SESSION, MediaSession.Token::class.java)
      } else {
        @Suppress("DEPRECATION")
        extras.getParcelable(Notification.EXTRA_MEDIA_SESSION) as? MediaSession.Token
      }
    } catch (_: Exception) {
      null
    } ?: return false
    return try {
      MediaController(context, token).playbackInfo?.playbackType == MediaController.PlaybackInfo.PLAYBACK_TYPE_REMOTE
    } catch (_: Exception) {
      false
    }
  }

  private fun liveToMap(sbn: StatusBarNotification): Map<String, Any?> {
    val n = sbn.notification
    val extras = n.extras
    val style = progressStyle(n)
    val hasProgress = extras.containsKey(Notification.EXTRA_PROGRESS)
    val text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT)

    return mapOf(
      "key" to sbn.key,
      "packageName" to sbn.packageName,
      "appLabel" to appLabel(sbn.packageName),
      "title" to extras.getCharSequence(Notification.EXTRA_TITLE)?.toString(),
      "text" to text?.toString(),
      "subText" to extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString(),
      "postTime" to sbn.postTime.toDouble(),
      "when" to n.`when`.toDouble(),
      "usesChronometer" to extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER, false),
      "chronometerCountDown" to extras.getBoolean(Notification.EXTRA_CHRONOMETER_COUNT_DOWN, false),
      "category" to n.category,
      "isPromoted" to extras.getBoolean("android.requestPromotedOngoing", false),
      "progress" to (style?.progress ?: if (hasProgress) extras.getInt(Notification.EXTRA_PROGRESS) else null),
      "progressMax" to (style?.max ?: if (hasProgress) extras.getInt(Notification.EXTRA_PROGRESS_MAX) else null),
      "progressIndeterminate" to extras.getBoolean(Notification.EXTRA_PROGRESS_INDETERMINATE, false),
      "segments" to style?.segments,
      "iconUri" to largeIconUri(sbn),
      "actions" to (n.actions?.mapIndexedNotNull { index, action ->
        // Reply actions need text input - not offered from the card.
        if (action.remoteInputs?.isNotEmpty() == true) null
        else mapOf("index" to index, "title" to (action.title?.toString() ?: ""))
      } ?: emptyList<Map<String, Any>>()),
    )
  }

  private class ProgressStyleInfo(val progress: Int, val max: Int, val segments: List<Map<String, Int>>)

  /**
   * Android 16's Notification.ProgressStyle (live updates: rides, deliveries).
   * Read by reflection so this compiles against older SDKs; null elsewhere.
   */
  private fun progressStyle(n: Notification): ProgressStyleInfo? {
    if (Build.VERSION.SDK_INT < 36) return null
    return try {
      val style = Notification.Builder.recoverBuilder(context, n).style ?: return null
      if (style.javaClass.simpleName != "ProgressStyle") return null
      val cls = style.javaClass
      val progress = cls.getMethod("getProgress").invoke(style) as Int
      val segments = (cls.getMethod("getProgressSegments").invoke(style) as? List<*>).orEmpty().mapNotNull { segment ->
        segment ?: return@mapNotNull null
        val sc = segment.javaClass
        mapOf(
          "length" to (sc.getMethod("getLength").invoke(segment) as Int),
          "color" to (sc.getMethod("getColor").invoke(segment) as Int),
        )
      }
      val max = segments.sumOf { it["length"] ?: 0 }.takeIf { it > 0 } ?: 100
      ProgressStyleInfo(progress, max, segments)
    } catch (e: Exception) {
      null
    }
  }

  // ---------------------------------------------------------------- messages

  /**
   * The notification's buttons: its own, then those it put in the wearable extension (Instagram and some other chat apps keep
   * Reply and Like there). Indexes count across both, so `invokeNotificationAction` finds the same one.
   */
  @Suppress("DEPRECATION")
  private fun allActions(n: Notification): List<Notification.Action> {
    val own = n.actions?.toList() ?: emptyList()
    val wear = try {
      n.extras.getBundle("android.wearable.EXTENSIONS")?.getParcelableArrayList<Notification.Action>("actions")
    } catch (e: Exception) {
      null
    } ?: emptyList()
    return own + wear
  }

  private fun isMessageCandidate(sbn: StatusBarNotification): Boolean {
    if (sbn.packageName == context.packageName) return false
    val n = sbn.notification
    if ((n.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return false
    if ((n.flags and Notification.FLAG_ONGOING_EVENT) != 0) return false
    val extras = n.extras
    if (extras.containsKey(Notification.EXTRA_MEDIA_SESSION)) return false
    val messaging = extras.getCharSequence(Notification.EXTRA_TEMPLATE)?.toString()?.endsWith("MessagingStyle") == true
    return messaging || n.category == Notification.CATEGORY_MESSAGE
  }

  private fun messageToMap(sbn: StatusBarNotification): Map<String, Any?> {
    val n = sbn.notification
    val extras = n.extras
    val parcels = extras.getParcelableArray(Notification.EXTRA_MESSAGES)
    val styled = if (parcels != null) {
      Notification.MessagingStyle.Message.getMessagesFromBundleArray(parcels)
    } else {
      emptyList()
    }
    val messages: List<Map<String, Any?>> = if (styled.isNotEmpty()) {
      styled.takeLast(8).map { m ->
        val mime = m.dataMimeType
        mapOf(
          "sender" to m.senderPerson?.name?.toString(),
          "text" to m.text?.toString(),
          "time" to m.timestamp.toDouble(),
          "mime" to mime,
          "uri" to m.dataUri?.toString(),
        )
      }
    } else {
      listOf(
        mapOf(
          "sender" to extras.getCharSequence(Notification.EXTRA_TITLE)?.toString(),
          "text" to (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString(),
          "time" to sbn.postTime.toDouble(),
          "mime" to null,
          "uri" to null,
        ),
      )
    }
    // The chat's name. In a one-to-one chat the other person's name comes from their latest message: some apps (Instagram) put
    // YOUR username in the conversation title there. A group keeps its conversation title (Instagram prefixes it with your
    // handle in brackets, which is dropped).
    val selfName = extras.getCharSequence(Notification.EXTRA_SELF_DISPLAY_NAME)?.toString()?.trim()
    val otherSender = styled.lastOrNull { it.senderPerson?.name?.toString()?.trim().let { n -> !n.isNullOrEmpty() && n != selfName } }
      ?.senderPerson?.name?.toString()
    val conversationTitle = extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)?.toString()?.takeIf { it.isNotBlank() && it.trim() != selfName }
    val plainTitle = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.takeIf { it.isNotBlank() && it.trim() != selfName }
    val isGroup = extras.getBoolean(Notification.EXTRA_IS_GROUP_CONVERSATION, false)
    val title = if (isGroup) {
      (conversationTitle ?: plainTitle ?: otherSender)?.let { name ->
        if (sbn.packageName == "com.instagram.android") name.replace(Regex("""^\([^)]*\)\s*"""), "").ifBlank { name } else name
      }
    } else {
      otherSender ?: conversationTitle ?: plainTitle
    }
    return mapOf(
      "key" to sbn.key,
      "packageName" to sbn.packageName,
      "appLabel" to appLabel(sbn.packageName),
      "title" to title,
      "isGroup" to isGroup,
      "postTime" to sbn.postTime.toDouble(),
      // The newest message from someone else that carries a picture (the last one may be your own reply, or have none).
      "iconUri" to messageIconUri(sbn, styled.lastOrNull { m -> m.senderPerson?.icon != null && m.senderPerson?.name?.toString()?.trim() != selfName }),
      "messages" to messages,
      "canReply" to allActions(n).any { it.remoteInputs?.isNotEmpty() == true },
      "actions" to allActions(n).mapIndexedNotNull { index, action ->
        if (action.remoteInputs?.isNotEmpty() == true) null
        else mapOf("index" to index, "title" to (action.title?.toString() ?: ""))
      },
    )
  }

  /** The chat's picture: the notification's large icon, else the last sender's profile picture. */
  private fun messageIconUri(sbn: StatusBarNotification, last: Notification.MessagingStyle.Message?): String? {
    val icon = sbn.notification.getLargeIcon() ?: last?.senderPerson?.icon ?: return null
    val file = File(File(context.cacheDir, MSG_ICON_DIR).apply { mkdirs() }, iconFileName(sbn))
    if (!file.exists()) {
      val bitmap = try {
        icon.loadDrawable(context)?.let { drawableToBitmap(it, 192) }
      } catch (e: Exception) {
        null
      } ?: return null
      FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
    return "file://${file.absolutePath}"
  }

  private fun iconFileName(sbn: StatusBarNotification): String =
    "${sbn.key.hashCode().toUInt()}_${sbn.notification.`when`}.png"

  /** The notification's large icon (a map snippet, a contact, a driver…) as a PNG file. */
  private fun largeIconUri(sbn: StatusBarNotification): String? {
    val icon = sbn.notification.getLargeIcon() ?: return null
    val file = File(File(context.cacheDir, ICON_DIR).apply { mkdirs() }, iconFileName(sbn))
    if (!file.exists()) {
      val bitmap = try {
        icon.loadDrawable(context)?.let { drawableToBitmap(it, 256) }
      } catch (e: Exception) {
        null
      } ?: return null
      FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
    return "file://${file.absolutePath}"
  }

  private fun sendPendingIntent(intent: PendingIntent, fillIn: Intent? = null): Boolean = try {
    if (Build.VERSION.SDK_INT >= 34) {
      // Canopy is in the foreground; allow the target activity to start from it.
      val options = ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(1).toBundle()
      intent.send(context, 0, fillIn, null, null, null, options)
    } else {
      intent.send(context, 0, fillIn)
    }
    true
  } catch (e: Exception) {
    false
  }

  private fun openApp(packageName: String) {
    val launch = context.packageManager.getLaunchIntentForPackage(packageName) ?: return
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(launch)
  }

  // ---------------------------------------------------------------- media sessions

  private fun listenerComponent() = ComponentName(context, CanopyNotificationListenerService::class.java)

  private fun startMediaWatch() {
    if (watchingSessions) return
    try {
      if (!hasNotificationAccess()) return
      val manager = context.getSystemService(Context.MEDIA_SESSION_SERVICE) as MediaSessionManager
      manager.addOnActiveSessionsChangedListener(sessionsChanged, listenerComponent(), main)
      sessionManager = manager
      watchingSessions = true
      rebindControllers(manager.getActiveSessions(listenerComponent()))
    } catch (e: Exception) {
      // No access yet (or no context): retried from getMediaSessions.
      watchingSessions = false
    }
  }

  private fun stopMediaWatch() {
    sessionManager?.removeOnActiveSessionsChangedListener(sessionsChanged)
    controllers.values.forEach { (controller, callback) -> controller.unregisterCallback(callback) }
    controllers.clear()
    watchingSessions = false
  }

  /**
   * Notification access was switched off: Android sends one empty list and forgets the listener. Forget it here too,
   * so getMediaSessions starts watching again once access is back.
   */
  private fun dropWatchIfRefused() {
    try {
      if (!hasNotificationAccess()) stopMediaWatch()
    } catch (e: Exception) {
      // No context: Leaf is closing.
    }
  }

  private fun sessionKey(controller: MediaController) = "${controller.packageName}:${controller.sessionToken.hashCode()}"

  private fun rebindControllers(list: List<MediaController>) {
    val next = list.associateBy(::sessionKey)
    (controllers.keys - next.keys).forEach { key ->
      controllers.remove(key)?.let { (controller, callback) -> controller.unregisterCallback(callback) }
    }
    next.forEach { (key, controller) ->
      if (controllers.containsKey(key)) return@forEach
      val callback = object : MediaController.Callback() {
        override fun onMetadataChanged(metadata: MediaMetadata?) = queueMediaEmit()
        override fun onPlaybackStateChanged(state: PlaybackState?) = queueMediaEmit()
        override fun onSessionDestroyed() {
          controllers.remove(key)
          queueMediaEmit()
        }
      }
      controller.registerCallback(callback, main)
      controllers[key] = controller to callback
    }
  }

  private fun queueMediaEmit() {
    main.removeCallbacks(emitMedia)
    main.postDelayed(emitMedia, EMIT_DEBOUNCE_MS)
  }

  private fun artFileName(controller: MediaController): String {
    val md = controller.metadata
    // The same title sessionToMap shows: apps that only set the display title would otherwise share one picture for every track.
    val title = md?.getString(MediaMetadata.METADATA_KEY_TITLE) ?: md?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
    val id = "$title|${md?.getString(MediaMetadata.METADATA_KEY_ALBUM)}"
    return "${controller.packageName}_${id.hashCode().toUInt()}.jpg"
  }

  private fun sessionToMap(controller: MediaController): Map<String, Any?>? {
    val md = controller.metadata ?: return null
    val title = md.getString(MediaMetadata.METADATA_KEY_TITLE) ?: md.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
    if (title.isNullOrBlank()) return null
    val state = controller.playbackState
    val actions = state?.actions ?: 0L

    // Position right now (state.position is as of lastPositionUpdateTime).
    var position = state?.position ?: 0L
    if (state?.state == PlaybackState.STATE_PLAYING && state.lastPositionUpdateTime > 0) {
      position += ((SystemClock.elapsedRealtime() - state.lastPositionUpdateTime) * state.playbackSpeed).toLong()
    }
    val duration = md.getLong(MediaMetadata.METADATA_KEY_DURATION)

    return mapOf(
      "key" to sessionKey(controller),
      "packageName" to controller.packageName,
      "appLabel" to appLabel(controller.packageName),
      "title" to title,
      "artist" to (md.getString(MediaMetadata.METADATA_KEY_ARTIST)
        ?: md.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
        ?: md.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE)),
      "album" to md.getString(MediaMetadata.METADATA_KEY_ALBUM),
      "artUri" to artUri(controller, md),
      "durationMs" to (if (duration > 0) duration.coerceAtLeast(position).toDouble() else null),
      "positionMs" to position.coerceAtLeast(0L).toDouble(),
      "capturedAt" to System.currentTimeMillis().toDouble(),
      "speed" to (state?.playbackSpeed?.toDouble() ?: 1.0),
      "state" to when (state?.state) {
        PlaybackState.STATE_PLAYING -> "playing"
        PlaybackState.STATE_PAUSED -> "paused"
        PlaybackState.STATE_BUFFERING, PlaybackState.STATE_CONNECTING -> "buffering"
        PlaybackState.STATE_STOPPED -> "stopped"
        else -> "none"
      },
      "canPrevious" to ((actions and PlaybackState.ACTION_SKIP_TO_PREVIOUS) != 0L),
      "canNext" to ((actions and PlaybackState.ACTION_SKIP_TO_NEXT) != 0L),
      "canSeek" to ((actions and PlaybackState.ACTION_SEEK_TO) != 0L && duration > 0),
      // The app's own buttons on the session: id and name (the icon belongs to the app and isn't readable from here).
      "customActions" to (state?.customActions?.map { mapOf("action" to it.action, "name" to (it.name?.toString() ?: "")) } ?: emptyList<Map<String, Any>>()),
    )
  }

  private fun artUri(controller: MediaController, md: MediaMetadata): String? {
    val bitmap = md.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
      ?: md.getBitmap(MediaMetadata.METADATA_KEY_ART)
      ?: md.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
      ?: return null
    val file = File(File(context.cacheDir, ART_DIR).apply { mkdirs() }, artFileName(controller))
    if (!file.exists()) {
      val scale = minOf(1f, ART_MAX_EDGE.toFloat() / maxOf(bitmap.width, bitmap.height))
      val scaled = if (scale < 1f) {
        Bitmap.createScaledBitmap(bitmap, (bitmap.width * scale).toInt(), (bitmap.height * scale).toInt(), true)
      } else {
        bitmap
      }
      FileOutputStream(file).use { scaled.compress(Bitmap.CompressFormat.JPEG, 90, it) }
    }
    return "file://${file.absolutePath}"
  }

  // ---------------------------------------------------------------- helpers

  private fun appLabel(packageName: String): String = try {
    val info = context.packageManager.getApplicationInfo(packageName, 0)
    context.packageManager.getApplicationLabel(info).toString()
  } catch (e: Exception) {
    packageName
  }

  private fun drawableToBitmap(drawable: Drawable, maxEdge: Int): Bitmap? {
    if (drawable is BitmapDrawable && drawable.bitmap != null) {
      val b = drawable.bitmap
      val scale = minOf(1f, maxEdge.toFloat() / maxOf(b.width, b.height))
      return if (scale < 1f) Bitmap.createScaledBitmap(b, (b.width * scale).toInt(), (b.height * scale).toInt(), true) else b
    }
    val w = drawable.intrinsicWidth.takeIf { it > 0 } ?: maxEdge
    val h = drawable.intrinsicHeight.takeIf { it > 0 } ?: maxEdge
    val scale = minOf(1f, maxEdge.toFloat() / maxOf(w, h))
    val bitmap = Bitmap.createBitmap((w * scale).toInt().coerceAtLeast(1), (h * scale).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
    drawable.setBounds(0, 0, bitmap.width, bitmap.height)
    drawable.draw(Canvas(bitmap))
    return bitmap
  }

  /** Keep only the files still in use in a cache folder. */
  private fun cleanDir(dir: String, keep: Set<String>) {
    File(context.cacheDir, dir).listFiles()?.forEach { if (it.name !in keep) it.delete() }
  }

  private fun notificationToMap(notification: ActiveNotification): Map<String, Any?> = mapOf(
    "key" to notification.key,
    "packageName" to notification.packageName,
    "title" to notification.title,
    "text" to notification.text,
    "subText" to notification.subText,
    "postTime" to notification.postTime.toDouble(),
    "isOngoing" to notification.isOngoing,
    "category" to notification.category,
    "progress" to notification.progress,
    "progressMax" to notification.progressMax,
    "progressIndeterminate" to notification.progressIndeterminate,
    "liveUpdateExtras" to notification.liveUpdateExtras,
    "bigText" to notification.bigText,
    "isGroupSummary" to notification.isGroupSummary,
  )
}
