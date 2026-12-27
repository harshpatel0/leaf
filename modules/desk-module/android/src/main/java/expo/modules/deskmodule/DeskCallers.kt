package expo.modules.deskmodule

import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

private const val VERSION = 1
private const val STRANGERS_AT_ONCE = 8
private const val PROVE_WITHIN_S = 8L

/** What a scanned QR code held: the computer's key, and the secret that shows it was this phone that scanned it. */
class DeskCode(val computer: ByteArray, val secret: String)

/** `DIRECT`: a network the computer made for this phone (DeskDirect). */
enum class DeskWay { WIFI, DIRECT, BLUETOOTH, CABLE }

/** One caller's way in. It carries frames whole and in order, and knows nothing about what's in them. */
interface DeskWire {
  val way: DeskWay

  /** Fast enough for files and pictures. */
  val fast: Boolean get() = way != DeskWay.BLUETOOTH

  fun send(frame: ByteArray)

  /** Ends at once. */
  fun drop()

  /** Ends once what was sent has gone out. */
  fun hangUp()

  /** Slow: it asks for the next message (`DeskCallers.next`) once it has room, so what matters most can go first. */
  val asks: Boolean get() = false

  /** There's something to ask for. */
  fun wake() = Unit

  /** From the next frame on, its pieces are numbered. */
  fun number() = Unit

  /** The computer lacks these pieces: for each gap the first, and how many. */
  fun again(gaps: List<Pair<Int, Int>>) = Unit
}

/** More than this waiting for one computer, in characters, and it isn't keeping up. */
private const val MOST_WAITING = 4 * 1024 * 1024

/**
 * Everyone who's calling, however they got through. One that can't prove it's a paired computer is hung up on without a
 * word. Nothing here is Android's own, so it can be run on a computer against the real LeafDesk.
 */
class DeskCallers(private val phone: () -> DeskKeys, private val phoneName: () -> String, private val owner: Owner) {

  /** Called from the wires' own threads. */
  interface Owner {
    fun knows(computer: ByteArray): Boolean

    /** The computer with the scanned code has proved itself. Remember it. */
    fun paired(computer: ByteArray, name: String, way: DeskWay)
    fun connected(computer: ByteArray, way: DeskWay)

    /** `way`: how it was, until now. */
    fun disconnected(computer: ByteArray, way: DeskWay)
    fun heard(computer: ByteArray, message: JSONObject)
    fun piece(computer: ByteArray, transfer: Int, bytes: ByteArray)
  }

  /** Set only while "Pair a computer" is open and a code has been scanned. Used up by the first computer that proves it. */
  @Volatile
  var code: DeskCode? = null

  private class Caller(val mode: DeskMode, val channel: DeskChannel, val code: DeskCode?) {
    /** Once proved. */
    @Volatile
    var computer: ByteArray? = null

    /** Messages a slow wire hasn't asked for yet. They're only sealed as they leave, as that's the order they have to arrive in. */
    val soon = ArrayDeque<String>()
    val later = ArrayDeque<String>()
    var waiting = 0
  }

  private val callers = ConcurrentHashMap<DeskWire, Caller>()
  private val clock = Executors.newSingleThreadScheduledExecutor()

  /** Someone has called. */
  fun opened(wire: DeskWire, mode: DeskMode) {
    if (callers.values.count { it.computer == null } >= STRANGERS_AT_ONCE) return wire.drop()
    try {
      if (mode == DeskMode.PAIR) {
        val code = code ?: return wire.drop()
        val channel = DeskChannel.toNewComputer(phone(), code.computer)
        callers[wire] = Caller(mode, channel, code)
        // Only the computer that showed the code can read this.
        val hello = JSONObject().put("version", VERSION).put("secret", code.secret).put("name", phoneName())
        wire.send(channel.writeHandshake(hello.toString().toByteArray()))
      } else {
        callers[wire] = Caller(mode, DeskChannel.fromComputer(phone()), null)
      }
    } catch (_: Exception) {
      return end(wire)
    }
    clock.schedule({ if (callers[wire]?.let { it.computer == null } == true) end(wire) }, PROVE_WITHIN_S, TimeUnit.SECONDS)
  }

  /** One at a time for each wire. */
  fun heard(wire: DeskWire, frame: ByteArray) {
    val caller = callers[wire] ?: return
    try {
      if (!caller.channel.ready) return prove(wire, caller, frame)
      val computer = caller.computer ?: return
      when (val heard = caller.channel.open(frame)) {
        null -> {}
        is DeskHeard.Piece -> owner.piece(computer, heard.transfer, heard.bytes)
        is DeskHeard.Message ->
          when (heard.json.optString("t")) {
            "ping" -> sendTo(wire, caller, """{"t":"pong"}""", true)
            "again" -> wire.again(gapsOf(heard.json))
            else -> owner.heard(computer, heard.json)
          }
      }
    } catch (_: IOException) {
      end(wire)
    }
  }

  private fun prove(wire: DeskWire, caller: Caller, bytes: ByteArray) {
    val said = caller.channel.readHandshake(bytes)
    val computer = caller.channel.computer()
    if (caller.mode == DeskMode.PAIR) {
      synchronized(this) {
        if (code !== caller.code) throw IOException("code used")
        code = null
      }
      val name = try {
        JSONObject(String(said, Charsets.UTF_8)).optString("name")
      } catch (_: JSONException) {
        ""
      }
      owner.paired(computer, name.filter { !it.isISOControl() }.take(60).ifBlank { "Computer" }, wire.way)
      sendTo(wire, caller, """{"t":"paired"}""")
    } else {
      if (!owner.knows(computer)) throw IOException("not paired")
      // Asked for by a computer that can, over Bluetooth only.
      val numbered = wire.asks && asksFor("numbered", said)
      wire.send(caller.channel.writeHandshake(if (numbered) """{"numbered":true}""".toByteArray() else ByteArray(0)))
      if (numbered) wire.number()
      caller.channel.packs = wire.asks && asksFor("packed", said)
    }
    // Back before the old connection was seen to be gone, or moving to a better way. Which is best is the computer's to say: it's the one
    // that calls, and it only does for a better way than it has.
    val before = callers.filter { (other, it) -> other !== wire && it.computer?.contentEquals(computer) == true }.keys
    caller.computer = computer
    before.forEach { end(it) }
    owner.connected(computer, wire.way)
  }

  private fun gapsOf(asked: JSONObject): List<Pair<Int, Int>> {
    val gaps = asked.optJSONArray("gaps") ?: return emptyList()
    return (0 until gaps.length()).mapNotNull { gaps.optJSONArray(it) }.map { it.optInt(0) to it.optInt(1) }
  }

  private fun asksFor(what: String, said: ByteArray): Boolean = try {
    said.isNotEmpty() && JSONObject(String(said, Charsets.UTF_8)).optBoolean(what)
  } catch (_: JSONException) {
    false
  }

  /** One at a time for each caller: frames must leave in the order they were sealed. `soon`: ahead of what's still waiting. */
  private fun sendTo(wire: DeskWire, caller: Caller, json: String, soon: Boolean = false) {
    synchronized(caller) {
      if (!wire.asks) {
        for (frame in caller.channel.seal(json)) wire.send(frame)
        return
      }
      if (caller.waiting + json.length > MOST_WAITING) throw IOException("not keeping up")
      caller.waiting += json.length
      (if (soon) caller.soon else caller.later).addLast(json)
    }
    wire.wake()
  }

  /** The frames of the next message for a wire that asks. Null when there's none. */
  fun next(wire: DeskWire): List<ByteArray>? {
    val caller = callers[wire] ?: return null
    return synchronized(caller) {
      val json = caller.soon.removeFirstOrNull() ?: caller.later.removeFirstOrNull() ?: return null
      caller.waiting -= json.length
      caller.channel.seal(json)
    }
  }

  private fun end(wire: DeskWire) {
    closed(wire)
    wire.drop()
  }

  /** A wire has ended, from either side. Fine to say more than once. */
  fun closed(wire: DeskWire) {
    val computer = callers.remove(wire)?.computer ?: return
    if (!isConnected(computer)) owner.disconnected(computer, wire.way)
  }

  private fun find(computer: ByteArray) = callers.entries.find { it.value.computer?.contentEquals(computer) == true }

  fun isConnected(computer: ByteArray): Boolean = find(computer) != null

  /** Connected in a way that's fast enough for files. */
  fun isFast(computer: ByteArray): Boolean = find(computer)?.key?.fast == true

  fun wayOf(computer: ByteArray): DeskWay? = find(computer)?.key?.way

  fun isAnyoneOn(way: DeskWay): Boolean = callers.any { (wire, it) -> it.computer != null && wire.way == way }

  fun isOn(computer: ByteArray, way: DeskWay): Boolean = find(computer)?.key?.way == way

  /** False when it isn't connected. `soon`: small, and about the connection itself, so it goes ahead of what's waiting. */
  fun send(computer: ByteArray, json: String, soon: Boolean = false): Boolean = with(computer) { wire, caller -> sendTo(wire, caller, json, soon) }

  /** Part of a file. False when it isn't connected. */
  fun sendPiece(computer: ByteArray, transfer: Int, bytes: ByteArray, length: Int): Boolean = with(computer) { wire, caller ->
    synchronized(caller) { wire.send(caller.channel.seal(transfer, bytes, length)) }
  }

  private fun with(computer: ByteArray, send: (DeskWire, Caller) -> Unit): Boolean {
    val (wire, caller) = find(computer) ?: return false
    return try {
      send(wire, caller)
      true
    } catch (_: Exception) {
      end(wire)
      false
    }
  }

  /** Lets what was sent go out first. */
  fun hangUp(computer: ByteArray) {
    find(computer)?.key?.hangUp()
  }

  fun shutDown() {
    clock.shutdownNow()
  }
}
