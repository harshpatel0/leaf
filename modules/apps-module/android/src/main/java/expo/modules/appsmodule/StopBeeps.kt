package expo.modules.appsmodule

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import kotlin.math.PI
import kotlin.math.sin

/**
 * The stop alert's two quiet beeps - only ever through headphones. Nothing plays when the sound would come out of the
 * phone's speaker.
 */
object StopBeeps {
  private const val SAMPLE_RATE = 22050
  private const val FREQUENCY = 880.0
  private const val BEEP_MS = 140
  private const val GAP_MS = 180
  /** Quiet on purpose (the full range is 1.0). */
  private const val AMPLITUDE = 0.10

  private val HEADPHONE_TYPES = buildSet {
    add(AudioDeviceInfo.TYPE_WIRED_HEADPHONES)
    add(AudioDeviceInfo.TYPE_WIRED_HEADSET)
    add(AudioDeviceInfo.TYPE_BLUETOOTH_A2DP)
    add(AudioDeviceInfo.TYPE_BLUETOOTH_SCO)
    add(AudioDeviceInfo.TYPE_USB_HEADSET)
    add(AudioDeviceInfo.TYPE_HEARING_AID)
    if (Build.VERSION.SDK_INT >= 31) add(AudioDeviceInfo.TYPE_BLE_HEADSET)
  }

  private val attributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
    .build()

  /** Whether sound for a notification would come out of headphones right now. */
  fun onHeadphones(context: Context): Boolean {
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val devices = if (Build.VERSION.SDK_INT >= 33) {
      // Where this kind of sound is being sent, not just what is plugged in.
      audio.getAudioDevicesForAttributes(attributes)
    } else {
      audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).toList()
    }
    return devices.any { it.type in HEADPHONE_TYPES }
  }

  /** Two short, soft beeps on headphones. False (and silent) when the output is anything else. */
  fun play(context: Context): Boolean {
    if (!onHeadphones(context)) return false
    Thread {
      try {
        val beep = (SAMPLE_RATE * BEEP_MS / 1000)
        val gap = (SAMPLE_RATE * GAP_MS / 1000)
        val fade = SAMPLE_RATE / 100
        val samples = ShortArray(beep * 2 + gap)
        for (b in 0..1) {
          val start = b * (beep + gap)
          for (i in 0 until beep) {
            // A short fade in and out, so it clicks nowhere.
            val edge = minOf(1.0, minOf(i, beep - 1 - i).toDouble() / fade)
            samples[start + i] = (sin(2 * PI * FREQUENCY * i / SAMPLE_RATE) * edge * AMPLITUDE * Short.MAX_VALUE).toInt().toShort()
          }
        }
        val track = AudioTrack.Builder()
          .setAudioAttributes(attributes)
          .setAudioFormat(
            AudioFormat.Builder()
              .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
              .setSampleRate(SAMPLE_RATE)
              .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
              .build(),
          )
          .setBufferSizeInBytes(samples.size * 2)
          .setTransferMode(AudioTrack.MODE_STATIC)
          .build()
        track.write(samples, 0, samples.size)
        track.play()
        Thread.sleep((samples.size * 1000L / SAMPLE_RATE) + 150)
        track.release()
      } catch (e: Exception) {
        // No sound this time.
      }
    }.start()
    return true
  }
}
