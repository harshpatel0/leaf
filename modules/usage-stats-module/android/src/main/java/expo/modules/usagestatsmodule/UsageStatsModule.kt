package expo.modules.usagestatsmodule

import android.app.AppOpsManager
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

      usageStatsManager
        .queryAndAggregateUsageStats(sinceEpochMs.toLong(), System.currentTimeMillis())
        .filterKeys { it in wanted }
        .mapValues { (_, usage) -> usage.totalTimeInForeground / 60000.0 }
    }
  }

  /**
   * PACKAGE_USAGE_STATS can't be requested inline — the user grants it manually in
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
