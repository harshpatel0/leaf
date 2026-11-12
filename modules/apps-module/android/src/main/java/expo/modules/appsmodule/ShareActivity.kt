package expo.modules.appsmodule

import android.content.Context
import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

/**
 * "Save to Leaf" in other apps' share sheets. A small transparent window of its own (declared in the app manifest by
 * plugins/withLauncherWindow.js) that shows Leaf's own bottom sheet over the app you shared from, so sharing never
 * pulls you out of that app. It runs the same JS as the launcher, as the "LeafShare" component, handed the shared text.
 */
class ShareActivity : ReactActivity() {
  override fun attachBaseContext(base: Context) {
    super.attachBaseContext(LeafScale.wrap(base))
  }

  override fun getMainComponentName(): String = "LeafShare"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
    object : DefaultReactActivityDelegate(this, mainComponentName, true) {
      override fun getLaunchOptions(): Bundle = Bundle().apply { putString("text", sharedText(intent) ?: "") }
    }

  // No saved state: a share is always a fresh question.
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }

  /** Close with no transition, so the sheet's own slide-down is the only animation. */
  fun finishQuietly() {
    finish()
    @Suppress("DEPRECATION")
    overridePendingTransition(0, 0)
  }
}

/** The text of an ACTION_SEND text/plain intent (the subject goes first when it adds something), else null. */
internal fun sharedText(intent: Intent?): String? {
  if (intent == null || intent.action != Intent.ACTION_SEND) return null
  val body = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
  val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim().orEmpty()
  val text = if (subject.isNotEmpty() && !body.contains(subject)) "$subject\n$body".trim() else body
  return text.take(4000).ifEmpty { null }
}
