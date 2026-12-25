package expo.modules.deskmodule

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.nio.ByteBuffer
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Frames over Bluetooth, which carries a few hundred bytes at a time: each has its length in front (four bytes, big-endian), and the
 * lot is cut wherever it has to be. The other half is desktop/core/src/stream.rs.
 */
class DeskStream {
  private val arriving = ByteArrayOutputStream()

  /** The frames these bytes finish. */
  fun add(bytes: ByteArray): List<ByteArray> {
    arriving.write(bytes)
    val all = arriving.toByteArray()
    val frames = ArrayList<ByteArray>()
    var at = 0
    while (all.size - at >= 4) {
      val length = ByteBuffer.wrap(all, at, 4).int
      if (length !in 1..DESK_FRAME) throw IOException("not a frame")
      if (all.size - at - 4 < length) break
      frames += all.copyOfRange(at + 4, at + 4 + length)
      at += 4 + length
    }
    arriving.reset()
    arriving.write(all, at, all.size - at)
    return frames
  }

  companion object {
    fun cut(frame: ByteArray, most: Int): List<ByteArray> {
      val all = ByteBuffer.allocate(frame.size + 4).putInt(frame.size).put(frame).array()
      return (all.indices step most).map { all.copyOfRange(it, minOf(it + most, all.size)) }
    }
  }
}

/**
 * What the phone says about itself nearby. A paired computer can work it out from the phone's key, which only paired computers
 * have. To anyone else it's noise that changes every quarter of an hour, so it can't be used to follow you around.
 */
object DeskTag {
  const val LASTS_MS = 15 * 60 * 1000L
  private const val BYTES = 8

  fun at(phone: ByteArray, time: Long): ByteArray {
    val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(phone, "HmacSHA256")) }
    mac.update("leafdesk 1 nearby".toByteArray())
    return mac.doFinal(ByteBuffer.allocate(8).putLong(time / LASTS_MS).array()).copyOf(BYTES)
  }
}
