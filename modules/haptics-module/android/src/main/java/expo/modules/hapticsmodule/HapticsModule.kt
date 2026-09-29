package expo.modules.hapticsmodule

import android.content.Context
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Subtle, scalable haptics. On devices with rich haptics (Android 11+ haptic
 * primitives) it plays crisp low ticks / ticks / clicks at a real intensity
 * scale; otherwise a very short one-shot at a scaled amplitude; and on the
 * most basic motors a tiny fixed pulse, skipped at low strengths.
 */
class HapticsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val vibrator: Vibrator by lazy {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    }
  }

  private val richHaptics: Boolean by lazy {
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.R &&
      vibrator.hasVibrator() &&
      vibrator.areAllPrimitivesSupported(
        VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
        VibrationEffect.Composition.PRIMITIVE_TICK,
        VibrationEffect.Composition.PRIMITIVE_CLICK,
      )
  }

  override fun definition() = ModuleDefinition {
    Name("HapticsModule")

    Function("getCapabilities") {
      mapOf(
        "hasVibrator" to vibrator.hasVibrator(),
        "hasAmplitudeControl" to vibrator.hasAmplitudeControl(),
        "hasRichHaptics" to richHaptics,
      )
    }

    Function("play") { kind: String, scale: Double ->
      val strength = scale.coerceIn(0.0, 1.0).toFloat()
      if (strength <= 0f || !vibrator.hasVibrator()) return@Function
      val effect = when {
        richHaptics -> primitive(kind, strength)
        vibrator.hasAmplitudeControl() -> oneShot(kind, strength)
        // No strength control: only fire when the user wants noticeable feedback.
        strength >= 0.35f -> VibrationEffect.createOneShot(if (kind == "confirm") 14L else 8L, VibrationEffect.DEFAULT_AMPLITUDE)
        else -> null
      } ?: return@Function
      vibrate(effect)
    }
  }

  private fun primitive(kind: String, strength: Float): VibrationEffect? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null
    val id = when (kind) {
      "tick" -> VibrationEffect.Composition.PRIMITIVE_LOW_TICK
      "select" -> VibrationEffect.Composition.PRIMITIVE_TICK
      else -> VibrationEffect.Composition.PRIMITIVE_CLICK
    }
    return VibrationEffect.startComposition().addPrimitive(id, strength).compose()
  }

  private fun oneShot(kind: String, strength: Float): VibrationEffect {
    // Short and light: these are bumps, not buzzes.
    val (ms, peak) = when (kind) {
      "tick" -> 6L to 90
      "select" -> 9L to 140
      else -> 14L to 200
    }
    val amplitude = (peak * strength).toInt().coerceIn(1, 255)
    return VibrationEffect.createOneShot(ms, amplitude)
  }

  private fun vibrate(effect: VibrationEffect) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      // Touch usage: honours the system's "touch feedback" setting.
      vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH))
    } else {
      vibrator.vibrate(effect)
    }
  }
}
