package expo.modules.appsmodule

import android.accessibilityservice.AccessibilityService
import android.os.Build
import android.view.accessibility.AccessibilityEvent

/**
 * Lets Leaf press the system's lock button (a double tap on a blank spot of the
 * home screen). It listens to nothing - no events, no window content - and
 * exists only because Android offers "lock screen" to apps through accessibility.
 */
class LockScreenService : AccessibilityService() {
  override fun onServiceConnected() {
    super.onServiceConnected()
    instance = this
  }

  override fun onUnbind(intent: android.content.Intent?): Boolean {
    if (instance === this) instance = null
    return super.onUnbind(intent)
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {}

  override fun onInterrupt() {}

  companion object {
    @Volatile
    private var instance: LockScreenService? = null

    fun isConnected(): Boolean = instance != null

    /** Locks the screen. False when the service isn't on, or the phone is older than Android 9. */
    fun lock(): Boolean {
      val service = instance ?: return false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false
      return service.performGlobalAction(GLOBAL_ACTION_LOCK_SCREEN)
    }
  }
}
