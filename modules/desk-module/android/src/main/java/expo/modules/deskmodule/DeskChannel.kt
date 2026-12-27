package expo.modules.deskmodule

import com.southernstorm.noise.protocol.CipherState
import com.southernstorm.noise.protocol.HandshakeState
import com.southernstorm.noise.protocol.Noise
import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.nio.ByteBuffer
import java.security.GeneralSecurityException
import java.util.zip.DeflaterOutputStream

private const val PROTOCOL = "Noise_IK_25519_ChaChaPoly_SHA256"
const val DESK_FRAME = 65_535

/** What fits in a Noise message beside its 16 bytes of proof and one of ours saying whether more follows. */
private const val PIECE = DESK_FRAME - 16 - 1
private const val LAST: Byte = 0
private const val MORE: Byte = 1

/** Part of a file: four bytes saying which, then what is in it. These come between other messages, or in the middle of one. */
private const val FILE: Byte = 2

/** As `LAST`, for a message that was made smaller (zlib) before it was cut up. */
private const val PACKED: Byte = 3

/** Anything shorter hardly gets smaller. */
private const val PACK_FROM = 200

/** How much of a file fits in a frame. */
const val DESK_PIECE = PIECE - 4
private const val LONGEST = 16 * 1024 * 1024

/** What a connection is for. Part of the handshake itself, so one can't be passed off as the other. */
enum class DeskMode(val path: String, prologue: String) {
  PAIR("/pair", "leafdesk 1 pair"),
  SESSION("/session", "leafdesk 1 session");

  val prologue = prologue.toByteArray()
}

/** What a computer sent. */
sealed interface DeskHeard {
  class Message(val json: JSONObject) : DeskHeard
  class Piece(val transfer: Int, val bytes: ByteArray) : DeskHeard
}

/** The phone's own key pair. */
class DeskKeys(val secret: ByteArray, val public: ByteArray) {
  companion object {
    fun create(): DeskKeys {
      val dh = Noise.createDH("25519")
      dh.generateKeyPair()
      return DeskKeys(ByteArray(32).also { dh.getPrivateKey(it, 0) }, ByteArray(32).also { dh.getPublicKey(it, 0) })
    }
  }
}

/**
 * Proves both sides to each other and then encrypts everything between them, the same on any transport
 * (docs/LEAFDESK_PROTOCOL.md). Takes and gives frames; carrying them is someone else's job. Anything that doesn't add up
 * throws, and the connection is over.
 */
class DeskChannel private constructor(private val handshake: HandshakeState) {
  private var sender: CipherState? = null
  private var receiver: CipherState? = null
  private val arriving = ByteArrayOutputStream()

  val ready: Boolean get() = receiver != null

  /** The computer can unpack messages, and the connection is slow enough for that to matter. */
  @Volatile
  var packs = false

  /** The computer's key. Proved once a message from it has been read. */
  fun computer(): ByteArray = ByteArray(32).also { handshake.remotePublicKey.getPublicKey(it, 0) }

  fun writeHandshake(payload: ByteArray): ByteArray {
    val message = ByteArray(payload.size + 256)
    val length = handshake.writeMessage(message, 0, payload, 0, payload.size)
    finish()
    return message.copyOf(length)
  }

  fun readHandshake(message: ByteArray): ByteArray {
    val payload = ByteArray(message.size)
    val length = try {
      handshake.readMessage(message, 0, message.size, payload, 0)
    } catch (e: GeneralSecurityException) {
      throw IOException(e)
    } catch (e: IllegalStateException) {
      throw IOException(e)
    }
    finish()
    return payload.copyOf(length)
  }

  private fun finish() {
    if (handshake.action != HandshakeState.SPLIT) return
    val pair = handshake.split()
    sender = pair.sender
    receiver = pair.receiver
  }

  /** The frames for a message, to be sent in this order and before those of any later one. */
  fun seal(json: String): List<ByteArray> {
    val plainly = json.toByteArray(Charsets.UTF_8)
    if (plainly.size > LONGEST) throw IOException("message too big")
    val packed = if (packs && plainly.size >= PACK_FROM) pack(plainly).takeIf { it.size < plainly.size } else null
    val content = packed ?: plainly
    val last = if (packed != null) PACKED else LAST
    val frames = ArrayList<ByteArray>()
    var at = 0
    do {
      val length = minOf(PIECE, content.size - at)
      val plain = ByteArray(length + 1)
      plain[0] = if (at + length < content.size) MORE else last
      content.copyInto(plain, 1, at, at + length)
      frames += seal(plain)
      at += length
    } while (at < content.size)
    return frames
  }

  /** Each by itself, so nothing about one can be told from the size of another. */
  private fun pack(content: ByteArray): ByteArray = ByteArrayOutputStream().also { out -> DeflaterOutputStream(out).use { it.write(content) } }.toByteArray()

  /** The frame for part of a file, at most DESK_PIECE long. */
  fun seal(transfer: Int, bytes: ByteArray, length: Int): ByteArray {
    val plain = ByteBuffer.allocate(length + 5).put(FILE).putInt(transfer).put(bytes, 0, length)
    return seal(plain.array())
  }

  private fun seal(plain: ByteArray): ByteArray {
    val cipher = sender ?: throw IOException("not ready")
    val sealed = ByteArray(plain.size + 16)
    cipher.encryptWithAd(null, plain, 0, sealed, 0, plain.size)
    return sealed
  }

  /** The message this frame finishes, if it does, or the part of a file in it. A frame changed, dropped, repeated or out of order throws. */
  fun open(sealed: ByteArray): DeskHeard? {
    val cipher = receiver ?: throw IOException("not ready")
    if (sealed.size < 17) throw IOException("too short")
    val plain = ByteArray(sealed.size)
    val length = try {
      cipher.decryptWithAd(null, sealed, 0, plain, 0, sealed.size)
    } catch (e: GeneralSecurityException) {
      throw IOException(e)
    }
    if (plain[0] == FILE) {
      if (length < 5) throw IOException("too short")
      return DeskHeard.Piece(ByteBuffer.wrap(plain, 1, 4).int, plain.copyOfRange(5, length))
    }
    if (arriving.size() + length > LONGEST) throw IOException("message too big")
    arriving.write(plain, 1, length - 1)
    if (plain[0] != LAST) return null
    val text = arriving.toString("UTF-8")
    arriving.reset()
    return try {
      DeskHeard.Message(JSONObject(text))
    } catch (e: JSONException) {
      throw IOException(e)
    }
  }

  companion object {
    /** Pairing: the phone speaks first, to the key in the QR code. */
    fun toNewComputer(phone: DeskKeys, computer: ByteArray) = make(HandshakeState.INITIATOR, DeskMode.PAIR, phone) {
      it.remotePublicKey.setPublicKey(computer, 0)
    }

    /** Afterwards the computer speaks first, and the phone says nothing until it has. */
    fun fromComputer(phone: DeskKeys) = make(HandshakeState.RESPONDER, DeskMode.SESSION, phone) {}

    private fun make(role: Int, mode: DeskMode, phone: DeskKeys, more: (HandshakeState) -> Unit): DeskChannel {
      val handshake = HandshakeState(PROTOCOL, role)
      handshake.setPrologue(mode.prologue, 0, mode.prologue.size)
      handshake.localKeyPair.setPrivateKey(phone.secret, 0)
      more(handshake)
      handshake.start()
      return DeskChannel(handshake)
    }
  }
}
