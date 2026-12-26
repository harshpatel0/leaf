package expo.modules.deskmodule

import org.java_websocket.WebSocket
import org.java_websocket.drafts.Draft_6455
import org.java_websocket.handshake.ClientHandshake
import org.java_websocket.server.WebSocketServer
import java.net.InetSocketAddress
import java.nio.ByteBuffer

/** For the library, which counts a frame of exactly DESK_FRAME as too big. */
private const val LARGEST = DESK_FRAME + 1024

/** The way in over WiFi or WiFi Direct, while it's on. It listens on one address only. Who's calling is for `callers` to find out. */
class DeskServer(address: InetSocketAddress, private val callers: DeskCallers, private val way: DeskWay, private val listening: (Int) -> Unit, private val failed: () -> Unit) :
  WebSocketServer(address, 1, listOf(Draft_6455(emptyList(), LARGEST))) {

  private class Wire(private val socket: WebSocket, override val way: DeskWay) : DeskWire {
    override fun send(frame: ByteArray) = socket.send(frame)
    override fun drop() = socket.closeConnection(1000, "")
    override fun hangUp() = socket.close(1000)
  }

  init {
    isReuseAddr = true
    connectionLostTimeout = 60
  }

  private fun wireOf(socket: WebSocket): Wire? = socket.getAttachment()

  override fun onStart() = listening(port)

  override fun onOpen(socket: WebSocket, request: ClientHandshake) {
    val mode = DeskMode.entries.find { it.path == request.resourceDescriptor }
    // LeafDesk's own client sends no Origin. A web page in a browser always does.
    if (mode == null || request.hasFieldValue("Origin")) return socket.closeConnection(1000, "")
    callers.opened(Wire(socket, way).also { socket.setAttachment(it) }, mode)
  }

  override fun onMessage(socket: WebSocket, frame: ByteBuffer) {
    val bytes = ByteArray(frame.remaining()).also { frame.get(it) }
    wireOf(socket)?.let { callers.heard(it, bytes) }
  }

  override fun onMessage(socket: WebSocket, text: String) = socket.closeConnection(1000, "")

  override fun onClose(socket: WebSocket, code: Int, reason: String, remote: Boolean) {
    wireOf(socket)?.let(callers::closed)
  }

  override fun onError(socket: WebSocket?, e: Exception) {
    if (socket == null) failed()
  }

  fun shutDown() = stop(500)
}
