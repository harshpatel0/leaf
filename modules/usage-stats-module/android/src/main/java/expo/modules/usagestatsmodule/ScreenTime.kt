package expo.modules.usagestatsmodule

import android.app.usage.UsageEvents.Event
import android.app.usage.UsageStatsManager
import android.content.Context

/** Android's order isn't always the same: an app can open just before the one it covers pauses, or before the screen counts as on. */
private const val TOGETHER_MS = 1500L
private const val WAKING_MS = 3000L
/** Read from this long before, to know what was open when the time asked about began. */
private const val LEAD_MS = 6 * 60 * 60 * 1000L

/**
 * How long each app was on the phone's own screen in that time, in milliseconds. Needs usage access.
 *
 * Not queryAndAggregateUsageStats: it adds up whole stored buckets (often a full day), so anything that overlaps, such as yesterday
 * evening, is counted too. It also counts apps on other displays, and while the phone's locked.
 */
fun timeOnPhone(context: Context, since: Long, now: Long): Map<String, Long> {
  val events = (context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager).queryEvents(since - LEAD_MS, now)
  val event = Event()
  val time = ScreenTime(since)
  while (events.hasNextEvent()) {
    events.getNextEvent(event)
    time.hear(event.eventType, event.packageName, event.className, event.timeStamp)
  }
  time.pass(now)
  return time.totals
}

/**
 * Adds up the time each app was on the phone's own screen while you could see it.
 *
 * An app can also be open on another display, such as a window of LeafDesk's, and stays open there while the phone does something
 * else, or is off. Events don't say which display they're about, but an app that opens there doesn't pause the one on the phone. So the
 * phone's is the one that takes over from another, and any that opens beside it is elsewhere. In split screen, the other half is too.
 */
internal class ScreenTime(private val since: Long) {
  val totals = HashMap<String, Long>()

  /** What's open on any display: each screen of an app, and since when. */
  private val open = LinkedHashMap<Pair<String, String?>, Long>()
  private val elsewhere = HashSet<String>()
  private var here: String? = null
  /** What was on the phone when it was last put away. */
  private var before: String? = null
  private var on = true
  private var locked = false
  private var at = 0L

  private val seen get() = on && !locked

  fun hear(type: Int, app: String, screen: String?, time: Long) {
    pass(time)
    when (type) {
      Event.ACTIVITY_RESUMED -> opened(app, screen, time)
      Event.ACTIVITY_PAUSED -> paused(app, screen, time)
      Event.SCREEN_INTERACTIVE -> change(time) { on = true }
      Event.SCREEN_NON_INTERACTIVE -> change(time) { on = false }
      Event.KEYGUARD_SHOWN -> change(time) { locked = true }
      Event.KEYGUARD_HIDDEN -> change(time) { locked = false }
      Event.DEVICE_SHUTDOWN, Event.DEVICE_STARTUP -> {
        open.clear()
        elsewhere.clear()
        here = null
        before = null
        on = true
        locked = false
      }
    }
  }

  /** Counts up to this moment. */
  fun pass(time: Long) {
    val app = here
    if (app != null && seen) {
      val spent = time - maxOf(at, since)
      if (spent > 0) totals[app] = (totals[app] ?: 0L) + spent
    }
    at = maxOf(at, time)
  }

  private fun isOpen(app: String) = open.keys.any { it.first == app }

  private fun opened(app: String, screen: String?, time: Long) {
    // Last, as the latest.
    open.remove(app to screen)
    open[app to screen] = time
    if (!seen || app == here) return
    if (here != null) elsewhere.add(app) else if (app !in elsewhere) here = app
  }

  private fun paused(app: String, screen: String?, time: Long) {
    open.remove(app to screen)
    // Everything pauses when the phone's put away, and is where it was once it's back.
    if (!seen || isOpen(app)) return
    elsewhere.remove(app)
    if (app != here) return
    here = open.entries.lastOrNull { time - it.value <= TOGETHER_MS }?.key?.first
    here?.let { elsewhere.remove(it) }
  }

  private inline fun change(time: Long, how: () -> Unit) {
    val was = seen
    how()
    if (was && !seen) {
      before = here ?: before
      here = null
    } else if (!was && seen) {
      // Opened while nobody could see the phone.
      for ((key, since) in open) if (key.first != before && time - since > WAKING_MS) elsewhere.add(key.first)
      // Otherwise it's the next to open.
      here = before?.takeIf(::isOpen) ?: open.keys.lastOrNull { it.first !in elsewhere }?.first
      here?.let { elsewhere.remove(it) }
    }
  }
}
