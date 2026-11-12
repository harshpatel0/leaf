package expo.modules.notificationsmodule

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Verification codes read straight from incoming texts (Settings -> At a Glance -> Read codes from texts).
 *
 * Android 15+ hides one-time codes from notification listeners ("Sensitive notification content hidden"), and Leaf
 * cannot be allowed to see them, so with this switched on (and the SMS permission granted) the text itself is read as
 * it arrives. Only a message that looks like a code is kept, and only as the sender, the digits and the time, for ten
 * minutes: the message text is never stored.
 */
object SmsCodes {
  private const val PREFS = "leaf_sms_codes"
  private const val KEY_ON = "on"
  private const val KEY_LIST = "list"
  const val TTL_MS = 10 * 60_000L

  private val WORDS = Regex("""\b(code|otp|verification|verify|passcode|one[- ]time|security|2fa|sign[- ]?in|log[- ]?in)\b""", RegexOption.IGNORE_CASE)
  private val DIGITS = Regex("""\b(\d{3}[- ]\d{3}|\d{4,8})\b""")

  /** Told when a code arrives while Leaf's JS is alive (the module wires this up). */
  @Volatile var onChange: (() -> Unit)? = null

  private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun enabled(context: Context): Boolean = prefs(context).getBoolean(KEY_ON, false)

  fun setEnabled(context: Context, on: Boolean) {
    val edit = prefs(context).edit().putBoolean(KEY_ON, on)
    if (!on) edit.remove(KEY_LIST)
    edit.apply()
  }

  /** A text has arrived: keep its code if it has one (and the switch is on). */
  fun handle(context: Context, sender: String, body: String, now: Long) {
    if (!enabled(context)) return
    if (!WORDS.containsMatchIn(body)) return
    val code = DIGITS.find(body)?.value ?: return
    val list = fresh(context, now)
    val entry = JSONObject().put("sender", sender).put("code", code).put("time", now)
    // The same code again (a resend) replaces the earlier one.
    val kept = JSONArray()
    for (i in 0 until list.length()) {
      val e = list.getJSONObject(i)
      if (e.getString("code") != code) kept.put(e)
    }
    kept.put(entry)
    prefs(context).edit().putString(KEY_LIST, kept.toString()).apply()
    onChange?.invoke()
  }

  private fun fresh(context: Context, now: Long): JSONArray {
    val out = JSONArray()
    val raw = prefs(context).getString(KEY_LIST, null) ?: return out
    try {
      val all = JSONArray(raw)
      for (i in 0 until all.length()) {
        val e = all.getJSONObject(i)
        if (now - e.getLong("time") < TTL_MS) out.put(e)
      }
    } catch (_: Exception) {
    }
    return out
  }

  /** The codes still fresh, newest last. */
  fun recent(context: Context, now: Long): List<Map<String, Any>> {
    val list = fresh(context, now)
    return (0 until list.length()).map { i ->
      val e = list.getJSONObject(i)
      mapOf("sender" to e.getString("sender"), "code" to e.getString("code"), "time" to e.getLong("time").toDouble())
    }
  }
}
