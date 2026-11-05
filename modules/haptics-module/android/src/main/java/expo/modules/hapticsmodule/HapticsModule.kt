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
 * Subtle, scalable haptics in Microsoft's vocabulary (hover, collide, align,
 * step, grow, success, error). On devices with rich haptics (Android 11+ haptic
 * primitives) each is a short composition at a real intensity scale; otherwise a
 * short waveform at a scaled amplitude; and on the most basic motors a tiny
 * fixed pulse (two for success / error), skipped at low strengths.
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
        strength >= 0.35f -> plainPulse(kind)
        else -> null
      } ?: return@Function
      vibrate(effect)
    }

    // Expand: a run of faint pops as elements come into view, one composition so the spacing is exact (rich haptics only; JS falls back).
    Function("expand") { count: Int, gapMs: Int, delayMs: Int, scale: Double ->
      val strength = scale.coerceIn(0.0, 1.0).toFloat()
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || !richHaptics || strength <= 0f || count <= 0) return@Function
      val c = VibrationEffect.startComposition()
      // Light, and each pop a touch softer, so the run settles instead of drumming. Starts near a step's level (see the levels note on primitive()).
      var pop = strength * 0.8f
      for (i in 0 until count.coerceAtMost(6)) {
        // A delay counts from the end of the previous pop (a few ms), so take that off the gap.
        val wait = if (i == 0) delayMs else (gapMs - POP_MS).coerceAtLeast(0)
        c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, pop.coerceIn(0f, 1f), wait)
        pop *= 0.88f
      }
      vibrate(c.compose())
    }

    // Microsoft: stop feedback when the interaction ends (a drag lets go mid-pulse).
    Function("stop") { vibrator.cancel() }
  }

  private companion object {
    /** About how long one low tick lasts. */
    const val POP_MS = 12
  }

  private fun has(id: Int) = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && vibrator.areAllPrimitivesSupported(id)

  // Levels: every kind peaks about as strong as a step (a click at 0.8, a tick or low tick at their top end), so no one waveform shouts over the rest.
  private fun primitive(kind: String, strength: Float): VibrationEffect? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null
    val low = VibrationEffect.Composition.PRIMITIVE_LOW_TICK
    val tick = VibrationEffect.Composition.PRIMITIVE_TICK
    val click = VibrationEffect.Composition.PRIMITIVE_CLICK
    val c = VibrationEffect.startComposition()
    when (kind) {
      // A light pulse: you're over something, and an action is coming.
      "hover" -> c.addPrimitive(low, strength)
      // A soft thud at a limit.
      "collide" ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && has(VibrationEffect.Composition.PRIMITIVE_THUD)) c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_THUD, strength * 0.7f)
        else c.addPrimitive(low, strength)
      // Sharp: it snapped into place.
      "align" -> c.addPrimitive(tick, strength)
      // Firm: a discrete change (a choice, a toggle, a detent).
      "step" -> c.addPrimitive(click, strength * 0.8f)
      // A rising pulse: motion, a transition, the system doing something.
      "grow" ->
        if (has(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE)) c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, strength * 0.4f)
        else c.addPrimitive(low, strength * 0.4f).addPrimitive(tick, strength * 0.55f, 25)
      // Ascending: it worked.
      "success" -> c.addPrimitive(low, strength * 0.6f).addPrimitive(click, strength * 0.8f, 55)
      // Descending: it didn't.
      "error" -> c.addPrimitive(click, strength * 0.8f).addPrimitive(low, strength * 0.6f, 55)
      else -> c.addPrimitive(click, strength * 0.8f)
    }
    return c.compose()
  }

  private fun amp(peak: Int, strength: Float) = (peak * strength).toInt().coerceIn(1, 255)

  private fun oneShot(kind: String, strength: Float): VibrationEffect {
    // Short and light: these are bumps, not buzzes.
    return when (kind) {
      "hover" -> VibrationEffect.createOneShot(6L, amp(90, strength))
      "collide" -> VibrationEffect.createOneShot(12L, amp(110, strength))
      "align" -> VibrationEffect.createOneShot(7L, amp(150, strength))
      "grow" -> VibrationEffect.createWaveform(longArrayOf(0, 6, 4, 10), intArrayOf(0, amp(60, strength), 0, amp(120, strength)), -1)
      "success" -> VibrationEffect.createWaveform(longArrayOf(0, 8, 45, 12), intArrayOf(0, amp(100, strength), 0, amp(150, strength)), -1)
      "error" -> VibrationEffect.createWaveform(longArrayOf(0, 12, 45, 8), intArrayOf(0, amp(150, strength), 0, amp(100, strength)), -1)
      else -> VibrationEffect.createOneShot(10L, amp(150, strength))
    }
  }

  /** No strength control: a fixed pulse, two for the outcomes. */
  private fun plainPulse(kind: String): VibrationEffect = when (kind) {
    "success" -> VibrationEffect.createWaveform(longArrayOf(0, 8, 50, 12), -1)
    "error" -> VibrationEffect.createWaveform(longArrayOf(0, 14, 50, 14), -1)
    else -> VibrationEffect.createOneShot(8L, VibrationEffect.DEFAULT_AMPLITUDE)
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
