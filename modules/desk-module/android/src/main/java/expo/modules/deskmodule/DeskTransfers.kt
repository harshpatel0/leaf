package expo.modules.deskmodule

import org.json.JSONObject
import java.io.Closeable
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import kotlin.concurrent.thread

/** Sent but not yet known to have been written down at the other end. Enough to keep a fast network busy. */
private const val UNSEEN = 2 * 1024 * 1024L

/** How often to say how much has been written down. */
private const val SAY_EVERY = 256 * 1024L

/** With no word from the computer for this long, a transfer is given up. */
private const val PATIENCE_MS = 60_000L
private const val AT_ONCE = 8

/** Why something wasn't done, in words for the person at the computer. */
class DeskRefusal(message: String) : Exception(message)

/** Where files come from and go to. Each throws DeskRefusal when it won't. */
interface DeskStore {
  class Source(val name: String, val size: Long, val stream: InputStream)

  /** A file on its way in. It has its real name only once it's all there. */
  interface Sink {
    val stream: OutputStream
    fun keep()
    fun drop()
  }

  fun open(asked: JSONObject): Source
  fun create(asked: JSONObject): Sink
}

/** Back to the computer. Each is false when it has gone. */
interface DeskLine {
  fun say(message: JSONObject): Boolean
  fun piece(transfer: Int, bytes: ByteArray, length: Int): Boolean
}

/** Hears how files on their way are going: as each starts, a few times a second, and as it ends (`going`, `done` or `stopped`). */
fun interface DeskMoves {
  fun moving(transfer: Int, name: String, sending: Boolean, bytes: Long, size: Long, state: String)
}

/**
 * Files on their way to and from one computer, in pieces between the other messages (docs/LEAFDESK_PROTOCOL.md). Nothing
 * here is Android's own.
 */
class DeskTransfers(private val store: DeskStore, private val line: DeskLine, private val moves: DeskMoves = DeskMoves { _, _, _, _, _, _ -> }) : Closeable {
  /** So that word of a file is only a few times a second. */
  private class Pace {
    private var last = System.nanoTime()

    fun due(): Boolean {
      val now = System.nanoTime()
      return (now - last > MOVES_EVERY_NS).also { if (it) last = now }
    }
  }

  private class Leaving {
    private val lock = Object()
    private var seen = 0L
    private var over = false

    fun seen(bytes: Long) = synchronized(lock) {
      seen = maxOf(seen, bytes)
      lock.notifyAll()
    }

    fun end() = synchronized(lock) {
      over = true
      lock.notifyAll()
    }

    /** Waits for room to send more. False when it's been stopped. */
    fun room(sent: Long): Boolean = synchronized(lock) {
      var before = seen
      var until = System.nanoTime() / 1_000_000 + PATIENCE_MS
      while (!over && sent - seen >= UNSEEN) {
        val left = until - System.nanoTime() / 1_000_000
        if (left <= 0) throw DeskRefusal("Your computer stopped answering")
        lock.wait(left)
        if (seen > before) {
          before = seen
          until = System.nanoTime() / 1_000_000 + PATIENCE_MS
        }
      }
      !over
    }
  }

  /** `quiet`: for the clipboard, so not one of the files on their way. */
  private class Arriving(val sink: DeskStore.Sink, val name: String, val size: Long, val quiet: Boolean) {
    var written = 0L
    var said = 0L
    val pace = Pace()
  }

  private val leaving = HashMap<Int, Leaving>()
  private val arriving = HashMap<Int, Arriving>()
  private var closed = false

  /** False when the message isn't about a file. */
  fun heard(message: JSONObject): Boolean {
    val id = message.optInt("id", -1)
    when (message.optString("t")) {
      "get" -> give(id, message)
      // A picture for the clipboard comes as a file does. `store` tells them apart.
      "put", "picture" -> take(id, message)
      "got" -> synchronized(this) { leaving[id] }?.seen(message.optLong("bytes"))
      "done" -> finish(id)
      "stop" -> forget(id)
      // The computer has it all: nothing left to do.
      "saved" -> {}
      else -> return false
    }
    return true
  }

  private fun stop(id: Int, why: String) = line.say(JSONObject().put("t", "stop").put("id", id).put("message", why))

  private fun isFree(id: Int) = !closed && id >= 0 && id !in leaving && id !in arriving && leaving.size + arriving.size < AT_ONCE

  private fun give(id: Int, asked: JSONObject) {
    val going = Leaving()
    val free = synchronized(this) { isFree(id).also { if (it) leaving[id] = going } }
    if (!free) {
      stop(id, BUSY)
      return
    }
    thread(isDaemon = true, name = "LeafDesk file") {
      try {
        val source = store.open(asked)
        source.stream.use { send(id, source, going) }
      } catch (e: DeskRefusal) {
        stop(id, e.message.orEmpty())
      } catch (_: Exception) {
        // Gone, or not Leaf's to read.
        stop(id, "Your phone couldn’t read that file")
      } finally {
        synchronized(this) { leaving.remove(id) }
      }
    }
  }

  private fun send(id: Int, source: DeskStore.Source, going: Leaving) {
    var sent = 0L
    var state = "stopped"
    val pace = Pace()
    fun tell(now: String) = moves.moving(id, source.name, true, sent, source.size, now)
    tell("going")
    try {
      line.say(JSONObject().put("t", "put").put("id", id).put("name", source.name).put("size", source.size))
      val piece = ByteArray(DESK_PIECE)
      while (sent < source.size) {
        if (!going.room(sent)) return
        val length = source.stream.read(piece, 0, minOf(piece.size.toLong(), source.size - sent).toInt())
        if (length < 0) throw DeskRefusal("That file changed on your phone while it was being sent")
        if (!line.piece(id, piece, length)) return
        sent += length
        if (pace.due()) tell("going")
      }
      if (line.say(JSONObject().put("t", "done").put("id", id))) state = "done"
    } finally {
      tell(state)
    }
  }

  private fun take(id: Int, asked: JSONObject) {
    val size = asked.optLong("size", -1)
    val why = synchronized(this) {
      if (!isFree(id) || size < 0) return@synchronized BUSY
      try {
        arriving[id] = Arriving(store.create(asked), asked.optString("name"), size, asked.optString("t") == "picture")
        null
      } catch (e: DeskRefusal) {
        e.message
      } catch (_: Exception) {
        CANT_SAVE
      }
    }
    if (why != null) {
      stop(id, why)
      return
    }
    synchronized(this) { arriving[id] }?.let { tell(id, it, "going") }
    line.say(JSONObject().put("t", "go").put("id", id))
  }

  private fun tell(id: Int, file: Arriving, state: String) {
    if (!file.quiet) moves.moving(id, file.name, false, file.written, file.size, state)
  }

  /** The next piece of a file from the computer. One nobody is waiting for was on its way when the file was stopped. */
  fun piece(id: Int, bytes: ByteArray) {
    val file = synchronized(this) { arriving[id] } ?: return
    val failed = synchronized(file) {
      try {
        if (file.written + bytes.size > file.size) throw IOException("more than it said")
        file.sink.stream.write(bytes)
        file.written += bytes.size
        false
      } catch (_: IOException) {
        true
      }
    }
    if (failed) {
      forget(id)
      stop(id, CANT_SAVE)
      return
    }
    if (file.pace.due()) tell(id, file, "going")
    if (file.written - file.said >= SAY_EVERY) {
      file.said = file.written
      line.say(JSONObject().put("t", "got").put("id", id).put("bytes", file.written))
    }
  }

  private fun finish(id: Int) {
    val file = synchronized(this) { arriving.remove(id) } ?: return
    val saved = synchronized(file) {
      try {
        if (file.written != file.size) throw IOException("less than it said")
        file.sink.stream.close()
        file.sink.keep()
        true
      } catch (_: Exception) {
        file.sink.drop()
        false
      }
    }
    tell(id, file, if (saved) "done" else "stopped")
    if (saved) line.say(JSONObject().put("t", "saved").put("id", id)) else stop(id, CANT_SAVE)
  }

  private fun forget(id: Int) {
    val file = synchronized(this) {
      leaving.remove(id)?.end()
      arriving.remove(id)
    }
    file?.let {
      synchronized(it) { it.sink.drop() }
      tell(id, it, "stopped")
    }
  }

  /** Everything under way stops, and half a file isn't left behind. */
  override fun close() {
    val all = synchronized(this) {
      closed = true
      leaving.keys + arriving.keys
    }
    all.forEach {
      forget(it)
      stop(it, "Your phone stopped sharing files")
    }
  }

  private companion object {
    const val BUSY = "Your phone is busy with other files. Try again soon"
    const val MOVES_EVERY_NS = 400_000_000L
    const val CANT_SAVE = "Your phone couldn’t save that file"
  }
}
