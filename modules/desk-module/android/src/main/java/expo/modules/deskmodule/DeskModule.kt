package expo.modules.deskmodule

import android.content.Context
import android.os.Build
import android.provider.Settings
import android.util.Base64
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.net.InetSocketAddress
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

private const val EVENT_STATUS = "onStatus"
private const val EVENT_MESSAGE = "onMessage"
private const val EVENT_PHONE = "onPhone"
private const val EVENT_COPIED = "onCopied"

/** With no computer connected for this long, the server turns itself off. */
private const val IDLE_MINUTES = 10L

/**
 * LeafDesk on the phone: the server while it's on, and which computers may use it. Off unless you turn it on, and off again
 * by itself when idle or when the WiFi goes. What the messages mean is up to JS (src/desk).
 */
class DeskModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val vault by lazy { DeskVault(context) }
  private val network by lazy { DeskNetwork(context) }

  /** Everything that starts or stops the server happens here, one at a time. */
  private val worker = Executors.newSingleThreadScheduledExecutor()
  private var idle: ScheduledFuture<*>? = null

  @Volatile
  private var server: DeskServer? = null

  @Volatile
  private var address: String? = null

  /** Why it isn't on, when it was asked to be: `wifi` or `failed`. */
  @Volatile
  private var problem: String? = null

  /** What the computer being paired will be allowed to do. */
  @Volatile
  private var pairMay = emptyList<String>()

  private val phoneMade = lazy {
    DeskPhone(context, { sendEvent(EVENT_PHONE, it) }, { sendEvent(EVENT_COPIED, mapOf("text" to it)) })
  }
  private val phone by phoneMade

  override fun definition() = ModuleDefinition {
    Name("DeskModule")

    Events(EVENT_STATUS, EVENT_MESSAGE, EVENT_PHONE, EVENT_COPIED)

    OnActivityEntersForeground { if (phoneMade.isInitialized()) phone.opened(appContext.currentActivity) }

    OnDestroy {
      if (phoneMade.isInitialized()) {
        phone.watch(false)
        phone.shareCopies(false, null)
      }
      worker.execute { stop(null) }
      worker.shutdown()
    }

    Function("status") { status() }

    /** Turns the server on. How it went arrives as a status. */
    Function("start") { worker.execute { start(null) } }

    Function("stop") { worker.execute { stop(null) } }

    /** Turns the server on and lets in the computer with this code, once. False when the code isn't one. */
    Function("pair") { key: String, secret: String, may: List<String> ->
      val computer = try {
        Base64.decode(key, Base64.URL_SAFE)
      } catch (_: IllegalArgumentException) {
        null
      }
      if (computer?.size != 32) {
        false
      } else {
        pairMay = may
        worker.execute { start(DeskCode(computer, secret)) }
        true
      }
    }

    /** "Pair a computer" was closed. */
    Function("cancelPairing") {
      worker.execute {
        server?.code = null
        tell()
      }
    }

    Function("setMay") { id: String, may: List<String> ->
      worker.execute {
        vault.computers.find { it.id == id }?.let { vault.put(it.copy(may = may)) }
        tell()
      }
    }

    Function("unpair") { id: String ->
      worker.execute {
        val computer = vault.computers.find { it.id == id }
        vault.remove(id)
        computer?.let {
          server?.send(it.key, """{"t":"unpair"}""")
          server?.hangUp(it.key)
        }
        tell()
      }
    }

    /** To one connected computer. False when it isn't. */
    Function("send") { id: String, json: String ->
      val computer = vault.computers.find { it.id == id }
      computer != null && server?.send(computer.key, json) == true
    }

    /** Whether to say how the phone is doing (battery and so on), as events. */
    Function("watchPhone") { on: Boolean -> phone.watch(on).let { } }

    /** Whether to say what's copied on the phone. Android only lets Leaf see it while Leaf is in front. */
    Function("shareCopies") { on: Boolean -> phone.shareCopies(on, appContext.currentActivity).let { } }

    Function("copy") { text: String -> phone.copy(text).let { } }
  }

  private fun status(): Map<String, Any?> {
    val on = server
    return mapOf(
      "on" to (on != null && address != null),
      "address" to address,
      "pairing" to (on?.code != null),
      "problem" to problem,
      "computers" to vault.computers.map {
        mapOf("id" to it.id, "name" to it.name, "may" to it.may, "connected" to (on?.isConnected(it.key) == true))
      },
    )
  }

  private fun tell() = sendEvent(EVENT_STATUS, status())

  private fun phoneName(): String =
    Settings.Global.getString(context.contentResolver, Settings.Global.DEVICE_NAME)?.takeIf { it.isNotBlank() } ?: Build.MODEL

  private fun start(code: DeskCode?) {
    problem = null
    server?.let {
      if (code != null) it.code = code
      waitIdle()
      return tell()
    }
    val here = network.join { worker.execute { stop("wifi") } } ?: return stop("wifi")
    val made = try {
      DeskServer(InetSocketAddress(here, 0), vault.keys(), phoneName(), Owner())
    } catch (_: Exception) {
      return stop("failed")
    }
    made.code = code
    made.isDaemon = true
    server = made
    made.start()
    waitIdle()
  }

  private fun stop(why: String?) {
    idle?.cancel(false)
    idle = null
    val ending = server
    server = null
    address = null
    problem = why
    network.leave()
    ending?.shutDown()
    tell()
  }

  private fun waitIdle() {
    idle?.cancel(false)
    idle = worker.schedule({
      val on = server
      if (on != null) if (vault.computers.any { on.isConnected(it.key) }) waitIdle() else stop(null)
    }, IDLE_MINUTES, TimeUnit.MINUTES)
  }

  private inner class Owner : DeskServer.Owner {
    override fun knows(computer: ByteArray) = vault.computers.any { it.key.contentEquals(computer) }

    override fun paired(computer: ByteArray, name: String) = vault.put(PairedComputer(computer, name, pairMay))

    override fun connected(computer: ByteArray) = tell()

    override fun disconnected(computer: ByteArray) {
      worker.execute {
        if (server != null) waitIdle()
        tell()
      }
    }

    override fun heard(computer: ByteArray, message: JSONObject) {
      val from = vault.computers.find { it.key.contentEquals(computer) } ?: return
      if (message.optString("t") == "unpair") {
        vault.remove(from.id)
        server?.hangUp(computer)
        return tell()
      }
      sendEvent(EVENT_MESSAGE, mapOf("computer" to from.id, "may" to from.may, "json" to message.toString()))
    }

    override fun listening(port: Int) {
      worker.execute {
        val on = server ?: return@execute
        address = "${on.address.address.hostAddress}:$port"
        network.announce(port)
        tell()
      }
    }

    override fun failed() = worker.execute { stop("failed") }
  }
}
