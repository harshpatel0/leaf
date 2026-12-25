package expo.modules.deskmodule

import org.java_websocket.WebSocket
import org.java_websocket.drafts.Draft_6455
import org.java_websocket.handshake.ClientHandshake
import org.java_websocket.server.WebSocketServer
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.net.InetSocketAddress
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

private const val VERSION = 1
private const val STRANGERS_AT_ONCE = 8
private const val PROVE_WITHIN_S = 8L

/** For the library, which counts a frame of exactly DESK_FRAME as too big. */
private const val LARGEST = DESK_FRAME + 1024

/** What a scanned QR code held: the computer's key, and the secret that shows it was this phone that scanned it. */
class DeskCode(val computer: ByteArray, val secret: String)

/**
 * The phone's server, while it's on. A caller that can't prove it's a paired computer is hung up on without a word. It
 * listens on one address only, and knows nothing about cards. Nothing here is Android's own, so it can be run on a
 * computer against the real LeafDesk.
 */
class DeskServer(address: InetSocketAddress, private val phone: DeskKeys, private val phoneName: String, private val owner: Owner) :
  WebSocketServer(address, 1, listOf(Draft_6455(emptyList(), LARGEST))) {

  /** Called from the server's own threads. */
  interface Owner {
    fun knows(computer: ByteArray): Boolean

    /** The computer with the scanned code has proved itself. Remember it. */
    fun paired(computer: ByteArray, name: String)
    fun connected(computer: ByteArray)
    fun disconnected(computer: ByteArray)
    fun heard(computer: ByteArray, message: JSONObject)
    fun piece(computer: ByteArray, transfer: Int, bytes: ByteArray)
    fun listening(port: Int)
    fun failed()
  }

  /** Set only while "Pair a computer" is open and a code has been scanned. Used up by the first computer that proves it. */
  @Volatile
  var code: DeskCode? = null

  private class Caller(val mode: DeskMode, val channel: DeskChannel, val code: DeskCode?) {
    /** Once proved. */
    @Volatile
    var computer: ByteArray? = null
  }

  private val clock = Executors.newSingleThreadScheduledExecutor()

  init {
    isReuseAddr = true
    connectionLostTimeout = 60
  }

  private fun callerOf(socket: WebSocket): Caller? = socket.getAttachment()

  private fun drop(socket: WebSocket) = socket.closeConnection(1000, "")

  override fun onStart() = owner.listening(port)

  override fun onOpen(socket: WebSocket, request: ClientHandshake) {
    val strangers = connections.count { callerOf(it)?.computer == null }
    val mode = DeskMode.entries.find { it.path == request.resourceDescriptor }
    // LeafDesk's own client sends no Origin. A web page in a browser always does.
    if (mode == null || request.hasFieldValue("Origin") || strangers > STRANGERS_AT_ONCE) return drop(socket)
    try {
      if (mode == DeskMode.PAIR) {
        val code = code ?: return drop(socket)
        val channel = DeskChannel.toNewComputer(phone, code.computer)
        socket.setAttachment(Caller(mode, channel, code))
        // Only the computer that showed the code can read this.
        val hello = JSONObject().put("version", VERSION).put("secret", code.secret).put("name", phoneName)
        socket.send(channel.writeHandshake(hello.toString().toByteArray()))
      } else {
        socket.setAttachment(Caller(mode, DeskChannel.fromComputer(phone), null))
      }
    } catch (_: Exception) {
      return drop(socket)
    }
    clock.schedule({ if (callerOf(socket)?.computer == null) drop(socket) }, PROVE_WITHIN_S, TimeUnit.SECONDS)
  }

  override fun onMessage(socket: WebSocket, frame: ByteBuffer) {
    val caller = callerOf(socket) ?: return
    val bytes = ByteArray(frame.remaining()).also { frame.get(it) }
    try {
      if (!caller.channel.ready) return prove(socket, caller, bytes)
      val computer = caller.computer ?: return
      when (val heard = caller.channel.open(bytes)) {
        null -> {}
        is DeskHeard.Piece -> owner.piece(computer, heard.transfer, heard.bytes)
        is DeskHeard.Message ->
          if (heard.json.optString("t") == "ping") sendTo(socket, caller, """{"t":"pong"}""") else owner.heard(computer, heard.json)
      }
    } catch (_: IOException) {
      drop(socket)
    }
  }

  private fun prove(socket: WebSocket, caller: Caller, bytes: ByteArray) {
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
      owner.paired(computer, name.filter { !it.isISOControl() }.take(60).ifBlank { "Computer" })
      sendTo(socket, caller, """{"t":"paired"}""")
    } else {
      if (!owner.knows(computer)) throw IOException("not paired")
      socket.send(caller.channel.writeHandshake(ByteArray(0)))
    }
    // Back again before the old connection was seen to be gone.
    connections.filter { it !== socket && callerOf(it)?.computer?.contentEquals(computer) == true }.forEach { drop(it) }
    caller.computer = computer
    owner.connected(computer)
  }

  /** One at a time per caller: frames must leave in the order they were sealed. */
  private fun sendTo(socket: WebSocket, caller: Caller, json: String) = synchronized(caller) {
    for (frame in caller.channel.seal(json)) socket.send(frame)
  }

  private fun find(computer: ByteArray): WebSocket? = connections.find { it.isOpen && callerOf(it)?.computer?.contentEquals(computer) == true }

  fun isConnected(computer: ByteArray): Boolean = find(computer) != null

  /** False when it isn't connected. */
  fun send(computer: ByteArray, json: String): Boolean = with(computer) { socket, caller -> sendTo(socket, caller, json) }

  /** Part of a file. False when it isn't connected. */
  fun sendPiece(computer: ByteArray, transfer: Int, bytes: ByteArray, length: Int): Boolean = with(computer) { socket, caller ->
    synchronized(caller) { socket.send(caller.channel.seal(transfer, bytes, length)) }
  }

  private fun with(computer: ByteArray, send: (WebSocket, Caller) -> Unit): Boolean {
    val socket = find(computer) ?: return false
    val caller = callerOf(socket) ?: return false
    return try {
      send(socket, caller)
      true
    } catch (_: Exception) {
      drop(socket)
      false
    }
  }

  /** Lets what was sent go out first. */
  fun hangUp(computer: ByteArray) {
    find(computer)?.close(1000)
  }

  override fun onMessage(socket: WebSocket, text: String) = drop(socket)

  override fun onClose(socket: WebSocket, code: Int, reason: String, remote: Boolean) {
    val computer = callerOf(socket)?.computer ?: return
    if (find(computer) == null) owner.disconnected(computer)
  }

  override fun onError(socket: WebSocket?, e: Exception) {
    if (socket == null) owner.failed()
  }

  fun shutDown() {
    clock.shutdownNow()
    stop(500)
  }
}
