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
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

private const val EVENT_STATUS = "onStatus"
private const val EVENT_MESSAGE = "onMessage"
private const val EVENT_PHONE = "onPhone"
private const val EVENT_COPIED = "onCopied"
private const val EVENT_SCREENSHOT = "onScreenshot"
private const val EVENT_DOING = "onDoing"
private const val EVENT_MOVING = "onMoving"

/** With no computer connected for this long, the server turns itself off. */
private const val IDLE_MINUTES = 10L

/**
 * LeafDesk on the phone: the ways in, and which computers may use them. Once a computer is paired it can use them all, and picks the best
 * there is: cable, then WiFi, then Bluetooth. Each has a switch, for you to stop it. WiFi Direct helps Bluetooth out, for as long as the
 * computer has something too big for that.
 *
 * WiFi is the one others could knock at, so it isn't left open: it opens when you say, or by itself once a paired computer has proved it's
 * near by Bluetooth or cable, and closes when idle or when the WiFi goes. Files and photos are dealt with here (DeskShare); what any other
 * message means is up to JS (src/desk).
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

  /** Everyone connected, either way. */
  private val callers = DeskCallers({ vault.keys() }, { phoneName() }, Owner())

  private val nearbyMade = lazy {
    DeskNearby(context, callers, { vault.keys().public }, { vault.nearby && vault.computers.isNotEmpty() }, ::nearbyChanged)
  }
  private val nearby by nearbyMade

  private val cable = DeskCable(callers, { vault.cable && vault.computers.isNotEmpty() }, { callers.code != null })

  private val direct by lazy { DeskDirect(context, callers, { vault.direct }) { tell() } }

  /** Computers on Bluetooth that asked for WiFi. */
  private val wantWifi = ConcurrentHashMap.newKeySet<String>()

  /** Why it isn't on, when it was asked to be: `wifi` or `failed`. */
  @Volatile
  private var problem: String? = null

  /** What the computer being paired will be allowed to do. */
  @Volatile
  private var pairMay = emptyList<String>()

  /** Whether each computer may use files, this time around or always. */
  private val gate = DeskGate({ id -> vault.computers.any { it.id == id && it.files } }) { tell() }

  /** Each connected computer's use of files, by its id. */
  private val shares = ConcurrentHashMap<String, DeskShare>()

  private val phoneMade = lazy {
    DeskPhone(context, { sendEvent(EVENT_PHONE, it) }, { sendEvent(EVENT_COPIED, mapOf("text" to it)) })
  }
  private val phone by phoneMade
  private val screenshotsMade = lazy { DeskScreenshots(context) { sendEvent(EVENT_SCREENSHOT) } }
  private val screenshots by screenshotsMade

  override fun definition() = ModuleDefinition {
    Name("DeskModule")

    Events(EVENT_STATUS, EVENT_MESSAGE, EVENT_PHONE, EVENT_COPIED, EVENT_SCREENSHOT, EVENT_DOING, EVENT_MOVING)

    OnActivityEntersForeground { if (phoneMade.isInitialized()) phone.opened(appContext.currentActivity) }

    OnDestroy {
      if (phoneMade.isInitialized()) {
        phone.watch(false)
        phone.shareCopies(false, null)
      }
      if (screenshotsMade.isInitialized()) screenshots.watch(false)
      if (nearbyMade.isInitialized()) nearby.shutDown()
      direct.shutDown()
      cable.stop()
      worker.execute {
        network.unwatch()
        stop(null)
        callers.shutDown()
      }
      worker.shutdown()
    }

    Function("status") { status() }

    /** Turns the server on. How it went arrives as a status. */
    Function("start") {
      worker.execute {
        vault.wifi = true
        start()
        lookForWifi()
      }
    }

    /** Turns it off, and it stays off until you turn it on. */
    Function("stop") {
      worker.execute {
        vault.wifi = false
        gate.clear()
        stop(null)
        lookForWifi()
      }
    }

    /** Whether paired computers may call over Bluetooth. Remembered. */
    Function("setNearby") { on: Boolean ->
      worker.execute {
        vault.nearby = on
        for (computer in vault.computers) sayNearby(computer.key)
        nearby.refresh()
      }
    }

    /** Whether paired computers may call by cable. Remembered. */
    Function("setCable") { on: Boolean ->
      worker.execute {
        vault.cable = on
        cable.refresh()
        tell()
      }
    }

    /** Whether paired computers may have the phone join them over WiFi Direct. Remembered. */
    Function("setDirect") { on: Boolean ->
      worker.execute {
        vault.direct = on
        if (!on) direct.close()
        for (computer in vault.computers) sayDirect(computer.key)
        tell()
      }
    }

    /** You may have allowed it, or not any more. */
    Function("checkDirect") { worker.execute { tell() } }

    /** Leaf has started: picks the cable up again if it's on. */
    Function("checkCable") { worker.execute { cable.refresh() } }

    /** Leaf has started, or something may have changed: picks Bluetooth up again if it's on. */
    Function("checkNearby") { nearby.refresh() }

    /** Lets in the computer with this code, once, over WiFi or by cable. False when the code isn't one. */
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
        worker.execute {
          vault.wifi = true
          callers.code = DeskCode(computer, secret)
          cable.refresh()
          start()
        }
        true
      }
    }

    /** "Pair a computer" was closed. */
    Function("cancelPairing") {
      worker.execute {
        callers.code = null
        cable.refresh()
        tell()
      }
    }

    Function("setMay") { id: String, may: List<String> ->
      worker.execute {
        vault.computers.find { it.id == id }?.let {
          vault.put(it.copy(may = may))
          // Files on their way that it was allowed until now stop.
          if (it.may.any { had -> had in DeskShare.PERMISSIONS && had !in may }) shares[id]?.let { _ -> share(it) }
        }
        tell()
      }
    }

    Function("unpair") { id: String ->
      worker.execute {
        val computer = vault.computers.find { it.id == id }
        vault.remove(id)
        computer?.let {
          callers.send(it.key, """{"t":"unpair"}""")
          callers.hangUp(it.key)
        }
        forgotten(id)
      }
    }

    /** To one connected computer. False when it isn't. */
    Function("send") { id: String, json: String ->
      val computer = vault.computers.find { it.id == id }
      computer != null && callers.send(computer.key, json)
    }

    /** Your answer to whether a computer may use files: `yes` until LeafDesk is turned off, `always`, or `no`. */
    Function("allowFiles") { id: String, answer: String ->
      worker.execute {
        val yes = answer != "no"
        gate.answer(id, yes)
        vault.computers.find { it.id == id }?.let {
          vault.put(it.copy(files = answer == "always"))
          if (!yes && shares.containsKey(id)) share(it)
          callers.send(it.key, """{"t":"files","allowed":$yes}""")
        }
        tell()
      }
    }

    /** The newest screenshot taken since then (milliseconds), if Leaf may see photos. */
    AsyncFunction("screenshot") { since: Double ->
      try {
        DeskPhotos(context).screenshot(since.toLong())
      } catch (_: SecurityException) {
        null
      }
    }

    /** Whether to say when a screenshot is taken. */
    Function("watchScreenshots") { on: Boolean -> if (on || screenshotsMade.isInitialized()) screenshots.watch(on) }

    /** Whether to say how the phone is doing (battery and so on), as events. */
    Function("watchPhone") { on: Boolean -> phone.watch(on).let { } }

    /** Whether to say what's copied on the phone. Android only lets Leaf see it while Leaf is in front. */
    Function("shareCopies") { on: Boolean -> phone.shareCopies(on, appContext.currentActivity).let { } }

    Function("copy") { text: String, secret: Boolean -> phone.copy(text, secret).let { } }
  }

  private fun status(): Map<String, Any?> {
    val on = server
    return mapOf(
      "on" to (on != null && address != null),
      "address" to address,
      "pairing" to (callers.code != null),
      "problem" to problem,
      "wifi" to vault.wifi,
      "nearby" to vault.nearby,
      "nearbyProblem" to if (nearbyMade.isInitialized()) nearby.problem else null,
      "direct" to vault.direct,
      "directAble" to direct.able,
      "directAllowed" to direct.isAllowedByAndroid(),
      "directState" to direct.state,
      "cable" to vault.cable,
      "cableFailed" to cable.failed,
      "computers" to vault.computers.map {
        mapOf(
          "id" to it.id,
          "name" to it.name,
          "may" to it.may,
          "connected" to callers.isConnected(it.key),
          "fast" to callers.isFast(it.key),
          "way" to callers.wayOf(it.key)?.name?.lowercase(),
          "wantsWifi" to (it.id in wantWifi),
          "files" to gate.of(it.id).text,
        )
      },
    )
  }

  private fun tell() = sendEvent(EVENT_STATUS, status())

  private fun phoneName(): String =
    Settings.Global.getString(context.contentResolver, Settings.Global.DEVICE_NAME)?.takeIf { it.isNotBlank() } ?: Build.MODEL

  /** From Android's own threads and the wires', which may still have something to say as Leaf closes. */
  private fun later(work: () -> Unit) {
    try {
      worker.execute(work)
    } catch (_: RejectedExecutionException) {
      // Closed.
    }
  }

  /** A paired computer is near, so the WiFi opens for it if it may. Nobody asked, so there's nobody to tell if it can't. */
  private fun startItself() {
    if (server != null || !vault.wifi) return
    start()
    if (server == null && callers.code == null) {
      problem = null
      tell()
    }
  }

  /** While a computer makes do with Bluetooth, any WiFi the phone is on or joins is worth a try. */
  private fun lookForWifi() {
    if (vault.wifi && vault.computers.any { callers.isOn(it.key, DeskWay.BLUETOOTH) }) network.watch { later(::startItself) } else network.unwatch()
  }

  private fun start() {
    problem = null
    server?.let {
      waitIdle()
      return tell()
    }
    val here = network.join { later { stop(if (callers.code != null) "wifi" else null) } } ?: return stop("wifi")
    val made = try {
      DeskServer(InetSocketAddress(here, 0), callers, DeskWay.WIFI, ::listening) { later { stop("failed") } }
    } catch (_: Exception) {
      return stop("failed")
    }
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
    // Without WiFi, the computer that's being paired can still come by cable.
    if (why == null) {
      callers.code = null
      cable.refresh()
    }
    wantWifi.clear()
    problem = why
    clearGate()
    network.leave()
    ending?.shutDown()
    tell()
  }

  /** What you allowed for now is over once nobody's connected any way. */
  private fun clearGate() {
    if (vault.computers.none { callers.isConnected(it.key) }) gate.clear()
  }

  private fun waitIdle() {
    idle?.cancel(false)
    idle = worker.schedule({
      val on = server
      if (on != null) if (callers.code != null || vault.computers.any { callers.isFast(it.key) }) waitIdle() else stop(null)
    }, IDLE_MINUTES, TimeUnit.MINUTES)
  }

  private fun find(key: ByteArray): PairedComputer? = vault.computers.find { it.key.contentEquals(key) }

  /** Starts a computer's use of files afresh. What was on its way stops. */
  private fun share(computer: PairedComputer) {
    val line = object : DeskLine {
      override fun say(message: JSONObject) = callers.send(computer.key, message.toString())
      override fun piece(transfer: Int, bytes: ByteArray, length: Int) = callers.sendPiece(computer.key, transfer, bytes, length)
    }
    val doing = { what: String, count: Int -> sendEvent(EVENT_DOING, mapOf("computer" to computer.id, "what" to what, "count" to count)) }
    val moves = DeskMoves { transfer, name, sending, bytes, size, state ->
      sendEvent(
        EVENT_MOVING,
        mapOf("computer" to computer.id, "transfer" to transfer, "name" to name, "sending" to sending, "done" to bytes.toDouble(), "size" to size.toDouble(), "state" to state),
      )
    }
    shares.put(computer.id, DeskShare(context, line, { callers.isFast(computer.key) }, { find(computer.key)?.may.orEmpty() }, { gate.isOpen(computer.id) }, { gate.check(computer.id) }, doing, moves))?.close()
  }

  private inner class Owner : DeskCallers.Owner {
    override fun knows(computer: ByteArray) = vault.computers.any { it.key.contentEquals(computer) }

    override fun paired(computer: ByteArray, name: String, way: DeskWay) {
      if (way == DeskWay.CABLE) vault.cable = true
      vault.put(PairedComputer(computer, name, pairMay))
      nearby.refresh()
      cable.refresh()
    }

    override fun connected(computer: ByteArray, way: DeskWay) {
      find(computer)?.let {
        share(it)
        if (callers.isFast(computer)) wantWifi.remove(it.id)
      }
      sayNearby(computer)
      sayDirect(computer)
      if (way == DeskWay.BLUETOOTH) direct.again { callers.send(computer, it.toString(), soon = true) }
      sayWhere(computer)
      tell()
      later(::lookForWifi)
    }

    override fun disconnected(computer: ByteArray, way: DeskWay) {
      shares.remove(PairedComputer.idOf(computer))?.close()
      later {
        lookForWifi()
        // Unplugged, it's most likely still here.
        if (way == DeskWay.CABLE && find(computer) != null) startItself()
        if (server != null) waitIdle()
        else clearGate()
        tell()
      }
    }

    override fun heard(computer: ByteArray, message: JSONObject) {
      val from = find(computer) ?: return
      if (message.optString("t") == "unpair") {
        vault.remove(from.id)
        callers.hangUp(computer)
        return forgotten(from.id)
      }
      if (message.optString("t") == "direct") {
        if (!message.optBoolean("on")) return direct.close()
        if (message.optBoolean("again")) return direct.again(message.optString("turn"))
        return direct.open(message.optString("turn"), message.optString("computer"), message.optBoolean("mayRun")) { callers.send(computer, it.toString(), soon = true) }
      }
      if (message.optString("t") == "wifi") return later {
        when {
          address != null -> sayWhere(computer)
          vault.wifi -> startItself()
          // You switched it off, so it's yours to say.
          else -> wantWifi += from.id
        }
        tell()
      }
      if (shares[from.id]?.heard(message) == true) return
      sendEvent(EVENT_MESSAGE, mapOf("computer" to from.id, "may" to from.may, "json" to message.toString()))
    }

    override fun piece(computer: ByteArray, transfer: Int, bytes: ByteArray) {
      shares[PairedComputer.idOf(computer)]?.piece(transfer, bytes)
    }

  }

  private fun listening(port: Int) = later {
    val on = server ?: return@later
    address = "${on.address.address.hostAddress}:$port"
    network.announce(port)
    wantWifi.clear()
    for (computer in vault.computers) sayWhere(computer.key)
    tell()
  }

  /** Unpaired, from either side. */
  private fun forgotten(id: String) {
    shares.remove(id)?.close()
    gate.forget(id)
    wantWifi.remove(id)
    nearby.refresh()
    cable.refresh()
    tell()
    later(::lookForWifi)
  }

  private fun nearbyChanged() {
    for (computer in vault.computers) sayNearby(computer.key)
    tell()
  }

  /** So LeafDesk can say what's in the way of Bluetooth at this end, before the WiFi goes. */
  private fun sayNearby(computer: ByteArray) {
    val said = JSONObject().put("t", "nearby").put("on", vault.nearby)
    // Left out when there's none.
    said.putOpt("problem", if (nearbyMade.isInitialized()) nearby.problem else null)
    callers.send(computer, said.toString(), soon = true)
  }

  /** So a computer only offers it with phones that can. */
  private fun sayDirect(computer: ByteArray) = callers.send(computer, """{"t":"direct","can":${direct.able && vault.direct}}""", soon = true)

  /** Tells a computer on Bluetooth where the WiFi's way in is, to move over to. */
  private fun sayWhere(computer: ByteArray) {
    val here = address ?: return
    if (!callers.isFast(computer)) callers.send(computer, JSONObject().put("t", "wifi").put("address", here).toString(), soon = true)
  }
}
