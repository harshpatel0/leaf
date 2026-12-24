package expo.modules.usagestatsmodule

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Process
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class UsageStatsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("UsageStatsModule")

    AsyncFunction("hasUsageAccess") {
      hasUsageAccess()
    }

    // packageName -> minutes of foreground usage in [sinceEpochMs, now]. Empty if access isn't granted.
    AsyncFunction("getUsageMinutes") { packageNames: List<String>, sinceEpochMs: Double ->
      if (!hasUsageAccess()) return@AsyncFunction emptyMap<String, Double>()

      val usageStatsManager = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
      val wanted = packageNames.toSet()

      // Not queryAndAggregateUsageStats: it adds up whole stored buckets (often a full day), so
      // anything that overlaps the window - yesterday evening - is counted too. Walk the events instead,
      // adding up resumed -> paused spans clipped to the window.
      val now = System.currentTimeMillis()
      val since = sinceEpochMs.toLong()
      val events = usageStatsManager.queryEvents(since, now)
      val event = UsageEvents.Event()
      val resumedAt = HashMap<String, Long>()
      val seen = HashSet<String>()
      val totalMs = HashMap<String, Long>()
      while (events.hasNextEvent()) {
        events.getNextEvent(event)
        val pkg = event.packageName
        if (pkg !in wanted) continue
        // Not ACTIVITY_STOPPED: a screen left for another in the same app stops after the next one has resumed,
        // so it would end the new screen's time. Every stop has its pause first.
        when (event.eventType) {
          UsageEvents.Event.ACTIVITY_RESUMED -> {
            seen.add(pkg)
            resumedAt[pkg] = event.timeStamp
          }
          UsageEvents.Event.ACTIVITY_PAUSED -> {
            // No resume seen first: it was already open when the window began.
            val first = seen.add(pkg)
            val start = resumedAt.remove(pkg) ?: if (first) since else continue
            totalMs[pkg] = (totalMs[pkg] ?: 0L) + (event.timeStamp - start).coerceAtLeast(0L)
          }
        }
      }
      for ((pkg, start) in resumedAt) totalMs[pkg] = (totalMs[pkg] ?: 0L) + (now - start).coerceAtLeast(0L)
      totalMs.mapValues { (_, ms) -> ms / 60000.0 }
    }
  }

  /**
   * PACKAGE_USAGE_STATS can't be requested inline - the user grants it manually in
   * Settings > Usage access, opened from JS via expo-intent-launcher.
   */
  private fun hasUsageAccess(): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = appOps.checkOpNoThrow(
      AppOpsManager.OPSTR_GET_USAGE_STATS,
      Process.myUid(),
      context.packageName,
    )
    return mode == AppOpsManager.MODE_ALLOWED
  }
}
