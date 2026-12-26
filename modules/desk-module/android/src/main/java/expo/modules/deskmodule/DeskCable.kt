package expo.modules.deskmodule

import android.net.LocalServerSocket
import android.net.LocalSocket
import java.io.DataInputStream
import java.io.IOException
import java.nio.ByteBuffer
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.atomic.AtomicLong
import kotlin.concurrent.thread

/** The same in desktop/src-tauri/src/features/cable.rs. */
private const val NAME = "leafdesk"
private const val PAIR_NAME = "leafdesk-pair"

/** Android's own numbers for adb's side of the phone: the shell, and root where adb runs as that. */
private val ADB = setOf(2000, 0)

/** A computer says something every 20 seconds. */
private const val SILENCE_MS = 60_000

/** Waiting to go out. More than this and it isn't keeping up. */
private const val MOST_WAITING = 32L * 1024 * 1024

/**
 * The way in by cable, through adb. It's a socket that only programs on this phone can reach, and only adb's is let in, so nothing
 * on a network or in another app can call here. A frame has its length in front (four bytes, big-endian), as over Bluetooth.
 *
 * There are two: one for computers that are paired (`wanted`), and one that's only there while a scanned code waits for its computer (`pairing`).
 */
class DeskCable(private val callers: DeskCallers, private val wanted: () -> Boolean, private val pairing: () -> Boolean) {
  private val sessions = Door(NAME, DeskMode.SESSION)
  private val pairs = Door(PAIR_NAME, DeskMode.PAIR)
  private val wires = HashSet<Wire>()

  /** It's switched on, but another copy of Leaf has the name, say. */
  val failed: Boolean get() = sessions.failed

  private inner class Wire(val socket: LocalSocket, val mode: DeskMode) : DeskWire {
    override val way = DeskWay.CABLE
    private val waiting = LinkedBlockingQueue<ByteArray>()
    private val bytes = AtomicLong()

    /** Never waits for the computer: whoever's sending may be the app itself. */
    override fun send(frame: ByteArray) {
      if (bytes.addAndGet(frame.size.toLong()) > MOST_WAITING) throw IOException("not keeping up")
      waiting += ByteBuffer.allocate(frame.size + 4).putInt(frame.size).put(frame).array()
    }

    override fun hangUp() {
      waiting += END
    }

    override fun drop() {
      synchronized(wires) { wires -= this }
      waiting += END
      callers.closed(this)
      try {
        // Closing alone doesn't wake whoever's reading.
        socket.shutdownInput()
        socket.shutdownOutput()
      } catch (_: IOException) {
        // It had ended already.
      }
      try {
        socket.close()
      } catch (_: IOException) {
        // As above.
      }
    }

    fun write() = quietly {
      while (true) {
        val next = waiting.take()
        if (next === END) return@quietly
        socket.outputStream.write(next)
        bytes.addAndGet(4L - next.size)
      }
    }

    fun read() = quietly {
      socket.soTimeout = SILENCE_MS
      val from = DataInputStream(socket.inputStream.buffered())
      while (true) {
        val length = from.readInt()
        if (length !in 1..DESK_FRAME) return@quietly
        callers.heard(this, ByteArray(length).also(from::readFully))
      }
    }

    private fun quietly(work: () -> Unit) {
      try {
        work()
      } catch (_: IOException) {
        // The cable's out, or either side hung up.
      }
      drop()
    }
  }

  /** Listens or stops, as is wanted now. Whoever came in to pair stays, if they may be here once they have. */
  @Synchronized
  fun refresh() {
    val (all, code) = wanted() to pairing()
    if (all) sessions.open() else sessions.close()
    if (code) pairs.open() else pairs.close()
    if (!all) hangUp { !code || it.mode == DeskMode.SESSION }
  }

  @Synchronized
  fun stop() {
    sessions.close()
    pairs.close()
    hangUp { true }
  }

  private fun hangUp(which: (Wire) -> Boolean) = synchronized(wires) { wires.filter(which) }.forEach { it.drop() }

  /** One name to call at. */
  private inner class Door(val name: String, val mode: DeskMode) {
    @Volatile
    private var server: LocalServerSocket? = null

    @Volatile
    var failed = false
      private set

    fun open() {
      if (server != null) return
      val made = try {
        LocalServerSocket(name)
      } catch (_: IOException) {
        failed = true
        return
      }
      failed = false
      server = made
      thread(isDaemon = true, name = name) { accept(made) }
    }

    fun close() {
      failed = false
      val ending = server ?: return
      server = null
      try {
        // Closing it doesn't end a wait for the next caller, but this does.
        android.system.Os.shutdown(ending.fileDescriptor, android.system.OsConstants.SHUT_RDWR)
      } catch (_: android.system.ErrnoException) {
        // Closed is enough.
      }
      ending.close()
    }

    private fun accept(from: LocalServerSocket) {
      while (true) {
        val socket = try {
          from.accept()
        } catch (_: IOException) {
          return
        }
        val isAdb = try {
          socket.peerCredentials.uid in ADB
        } catch (_: IOException) {
          false
        }
        if (!isAdb || server !== from) {
          socket.close()
          continue
        }
        val wire = Wire(socket, mode)
        synchronized(wires) { wires += wire }
        callers.opened(wire, mode)
        thread(isDaemon = true, name = "leafdesk-cable-in") { wire.read() }
        thread(isDaemon = true, name = "leafdesk-cable-out") { wire.write() }
      }
    }
  }

  private companion object {
    val END = ByteArray(0)
  }
}
