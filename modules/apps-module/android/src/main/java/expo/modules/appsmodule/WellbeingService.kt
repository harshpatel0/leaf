package expo.modules.appsmodule

import android.accessibilityservice.AccessibilityService
import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.view.accessibility.AccessibilityEvent
import android.view.inputmethod.InputMethodManager
import org.json.JSONObject
import java.util.Calendar

/** What the user set for one app (Settings -> Digital Wellbeing). */
data class AppLimit(val strict: Boolean, val minutes: Int, val waitSeconds: Int, val windowMinutes: Int)

/** Limits and the strict-mode clocks, kept in SharedPreferences so they work while Leaf's JS is asleep. */
object Wellbeing {
  const val STRICT_GAP_MS = 30 * 60_000L

  private const val PREFS = "leaf_wellbeing"

  @Volatile
  private var cache: Map<String, AppLimit>? = null

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun setLimits(context: Context, json: String) {
    prefs(context).edit().putString("limits", json).apply()
    cache = parse(json)
  }

  fun limitFor(context: Context, pkg: String): AppLimit? {
    val map = cache ?: parse(prefs(context).getString("limits", null)).also { cache = it }
    return map[pkg]
  }

  private fun parse(json: String?): Map<String, AppLimit> {
    if (json.isNullOrEmpty()) return emptyMap()
    return try {
      val root = JSONObject(json)
      root.keys().asSequence().associateWith { key ->
        val item = root.getJSONObject(key)
        AppLimit(item.optString("mode") == "strict", item.optInt("minutes", 0), item.optInt("waitSeconds", 15), item.optInt("windowMinutes", 2).coerceIn(2, 10))
      }
    } catch (e: Exception) {
      emptyMap()
    }
  }

  fun grantUntil(context: Context, pkg: String) = prefs(context).getLong("grantUntil_$pkg", 0L)
  fun lastGrant(context: Context, pkg: String) = prefs(context).getLong("lastGrant_$pkg", 0L)

  /** When strict mode lets the app open again for its two minutes (0 = now). */
  fun nextGrantAt(context: Context, pkg: String): Long {
    val last = lastGrant(context, pkg)
    return if (last == 0L) 0L else last + STRICT_GAP_MS
  }

  fun startGrant(context: Context, pkg: String, now: Long, windowMs: Long) {
    prefs(context).edit().putLong("grantUntil_$pkg", now + windowMs).putLong("lastGrant_$pkg", now).apply()
  }

  /** Set when a block couldn't be shown straight away; Leaf's JS picks it up when it comes to the front. */
  fun setPending(context: Context, pkg: String, now: Long) {
    prefs(context).edit().putString("pendingPkg", pkg).putLong("pendingAt", now).apply()
  }

  fun takePending(context: Context, now: Long): String? {
    val p = prefs(context)
    val pkg = p.getString("pendingPkg", null)
    val at = p.getLong("pendingAt", 0L)
    p.edit().remove("pendingPkg").remove("pendingAt").apply()
    return if (pkg != null && now - at < 10_000L) pkg else null
  }

  fun hasUsageAccess(context: Context): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    return appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName) == AppOpsManager.MODE_ALLOWED
  }

  /** Foreground time today for one app, counting the session that's still open. */
  @Suppress("DEPRECATION")
  fun usedTodayMs(context: Context, pkg: String, now: Long): Long {
    if (!hasUsageAccess(context)) return 0L
    val midnight = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }.timeInMillis
    val manager = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val events = manager.queryEvents(midnight, now)
    val event = UsageEvents.Event()
    var total = 0L
    var start = 0L
    var seen = false
    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      if (event.packageName != pkg) continue
      when (event.eventType) {
        UsageEvents.Event.MOVE_TO_FOREGROUND -> {
          seen = true
          if (start == 0L) start = event.timeStamp
        }
        UsageEvents.Event.MOVE_TO_BACKGROUND -> {
          // Never seen opening today: it was already open at midnight.
          if (start == 0L && !seen) start = midnight
          seen = true
          if (start != 0L) {
            total += event.timeStamp - start
            start = 0L
          }
        }
      }
    }
    if (start != 0L) total += now - start
    return total
  }
}

/**
 * App Limiter. Sees which app has just come to the front (window changes only - it reads no
 * screen content), and when that app is over its limit, brings Leaf's own "blocked" screen up.
 *
 * Strict: over the daily limit, the app opens for a few minutes (the user picks 2 to 10) at most once every 30 minutes.
 * Gentle: no limit at all - once the free time is used (straight away if it is 0), the app waits behind a countdown each time you open it.
 */
class WellbeingService : AccessibilityService() {
  private val handler = Handler(Looper.getMainLooper())
  private var current: String? = null
  private var gentlePass: String? = null
  /** When the app with the gentle pass was left (0: it hasn't been). A short trip elsewhere and back keeps the pass. */
  private var passLeftAt = 0L
  private var lastBlock = 0L
  private val recheck = Runnable { current?.let { evaluate(it) } }

  private val screenOff = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      handler.removeCallbacks(recheck)
      current = null
      if (gentlePass != null && passLeftAt == 0L) passLeftAt = System.currentTimeMillis()
    }
  }

  override fun onServiceConnected() {
    super.onServiceConnected()
    instance = this
    registerReceiver(screenOff, IntentFilter(Intent.ACTION_SCREEN_OFF))
  }

  override fun onUnbind(intent: Intent?): Boolean {
    if (instance === this) instance = null
    handler.removeCallbacks(recheck)
    try {
      unregisterReceiver(screenOff)
    } catch (e: Exception) {
      // Already gone.
    }
    return super.onUnbind(intent)
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
    val pkg = event.packageName?.toString() ?: return
    if (pkg == current || isTransient(pkg)) return
    current = pkg
    handler.removeCallbacks(recheck)
    // The pause is paid once: a pass lasts through windows opening over the app and quick trips away. It only ends
    // after the app has been left for a while.
    val pass = gentlePass
    if (pass != null) {
      val now = System.currentTimeMillis()
      if (pkg == pass) {
        if (passLeftAt != 0L && now - passLeftAt > PASS_AWAY_MS) gentlePass = null
        passLeftAt = 0L
      } else if (passLeftAt == 0L) {
        passLeftAt = now
      }
    }
    evaluate(pkg)
  }

  override fun onInterrupt() {}

  /** Keyboards and system bars open windows over an app without it having been left. */
  private fun isTransient(pkg: String): Boolean {
    if (pkg == "com.android.systemui" || pkg == "android") return true
    val ime = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
    return ime.enabledInputMethodList.any { it.packageName == pkg }
  }

  private fun evaluate(pkg: String) {
    val limit = Wellbeing.limitFor(this, pkg) ?: return
    val now = System.currentTimeMillis()
    val allowanceMs = limit.minutes * 60_000L
    val used = Wellbeing.usedTodayMs(this, pkg, now)

    if (!limit.strict) {
      // Gentle is only a pause before the app opens - never anything while you're in it, not even when the free
      // time runs out mid-use. Past the free time, each time you open the app you wait first.
      if (gentlePass != pkg && used >= allowanceMs) block(pkg, now)
      return
    }
    if (used < allowanceMs) {
      // Still under: look again the moment it runs out.
      handler.postDelayed(recheck, allowanceMs - used + 250)
      return
    }
    val until = Wellbeing.grantUntil(this, pkg)
    if (now < until) {
      handler.postDelayed(recheck, until - now + 250)
      return
    }
    block(pkg, now)
  }

  private fun block(pkg: String, now: Long) {
    if (now - lastBlock < BLOCK_GAP_MS) {
      // Too soon after the last block (another app's, or this one opened again at once): look again, never let it slip by.
      handler.removeCallbacks(recheck)
      handler.postDelayed(recheck, BLOCK_GAP_MS - (now - lastBlock))
      return
    }
    lastBlock = now
    Wellbeing.setPending(this, pkg, now)
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("leaf://blocked?pkg=" + Uri.encode(pkg)))
      .setPackage(packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      startActivity(intent)
    } catch (e: Exception) {
      // Handled below.
    }
    // If Android held the launch back, the app is still in front a moment later: send the user
    // Home instead (Leaf), where the pending block is picked up as it comes to the front.
    handler.postDelayed({
      if (current == pkg) performGlobalAction(GLOBAL_ACTION_HOME)
    }, 700)
  }

  companion object {
    /** Away from an app this long, and coming back to it pauses you again. */
    private const val PASS_AWAY_MS = 15_000L
    /** Blocks are shown at least this far apart. */
    private const val BLOCK_GAP_MS = 1500L

    @Volatile
    private var instance: WellbeingService? = null

    fun isConnected(): Boolean = instance != null

    /** "Open for a few minutes" (strict) or "Continue" (gentle). False when strict isn't due yet. */
    fun grant(context: Context, pkg: String): Boolean {
      val limit = Wellbeing.limitFor(context, pkg) ?: return true
      val now = System.currentTimeMillis()
      if (limit.strict) {
        if (now < Wellbeing.nextGrantAt(context, pkg)) return false
        Wellbeing.startGrant(context, pkg, now, limit.windowMinutes * 60_000L)
      } else {
        instance?.gentlePass = pkg
        instance?.passLeftAt = 0L
      }
      return true
    }
  }
}
