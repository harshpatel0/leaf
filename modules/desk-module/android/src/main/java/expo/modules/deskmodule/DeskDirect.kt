package expo.modules.deskmodule

import android.Manifest
import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.net.wifi.WpsInfo
import android.net.wifi.p2p.WifiP2pConfig
import android.net.wifi.p2p.WifiP2pDevice
import android.net.wifi.p2p.WifiP2pGroup
import android.net.wifi.p2p.WifiP2pManager
import android.os.Build
import android.os.Looper
import android.os.Parcel
import android.os.PowerManager
import org.json.JSONObject
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit

/** No try begins later than this. The last may take a minute more, which LeafDesk waits for (direct.rs). */
private const val JOIN_MS = 90_000L

/** For one try at finding it, the rounds that's made of, connecting, and an address after that. */
private const val FIND_MS = 18_000L
private const val ROUND_MS = 6000L
private const val CONNECT_MS = 25_000L
private const val ADDRESS_MS = 20_000L

/** Between tries, while the computer gets ready afresh. */
private const val REST_MS = 2000L

/** Android's numbers for a network it remembers and one it doesn't, and one of ours to find them by. */
private const val REMEMBERED = -2
private const val FORGOTTEN = -1
private const val MARK = 13

/** With nobody calling for this long, it closes: LeafDesk may have been shut, or carried off. */
private const val ALONE_S = 30L
private const val LOOK_MS = 500L

/** LeafDesk tries this one by itself (direct.rs), as Bluetooth may be gone by the time the phone could say. */
private const val PORT = 47126

/**
 * Without a line to it, Android puts WiFi Direct away, and may give this phone another address the next time. Two devices pairing by push
 * button within two minutes is something the other end has to refuse, so it stays the same one for that long.
 */
private const val KEEP_S = 150L

/** By then what's said goes over WiFi Direct: Bluetooth may have gone before it got there. */
private const val RESAY_S = 5L

/** How much the phone wants to run the network itself, of 15. */
private const val RUN_IT = 15
private const val JOIN_IT = 0

/** Said again every few seconds while it's on, so it ends by itself if that stops. */
private const val STAY_UP_MS = 60_000L

/** An answer that may not have arrived is given again when the computer's back within this. */
private const val AGAIN_S = 60L

/**
 * The way in over WiFi Direct: a link between a paired computer and this phone alone, arranged over Bluetooth. The phone finds the computer
 * by its name and asks to connect, and the computer lets it in by itself (host.rs). The phone keeps its own WiFi and mobile data. It uses a fair bit of battery, so it's only open while the computer needs it, and it closes by itself after.
 * It never turns WiFi on.
 */
@SuppressLint("MissingPermission") // `problem` is asked before anything here is used.
class DeskDirect(private val context: Context, private val callers: DeskCallers, private val allowed: () -> Boolean, private val changed: () -> Unit) {
  private val worker = Executors.newSingleThreadScheduledExecutor()
  private val manager = context.getSystemService(Context.WIFI_P2P_SERVICE) as? WifiP2pManager
  private var channel: WifiP2pManager.Channel? = null

  /** Android's line of the last connection, for the next one. See `KEEP_S`. */
  @Volatile
  private var spare: WifiP2pManager.Channel? = null
  private var closings = 0
  private var server: DeskServer? = null
  private var alone = 0L

  /** With the phone locked, its processor would sleep between one thing and the next, and everything would crawl. */
  private val awake = (context.getSystemService(Context.POWER_SERVICE) as PowerManager)
    .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "leaf:desk-direct").apply { setReferenceCounted(false) }

  /** Says when the screen goes off and on, for LeafDesk's log. */
  private var screen: BroadcastReceiver? = null

  /** Which way round worked last: whether this phone ran the network. That's tried first. */
  private var ranIt = true

  /** What was last said to a computer about all this, and when. */
  private val said = LinkedHashMap<String, JSONObject>()
  private var saidAt = 0L

  /** `opening`, `on`, or null while it's closed. */
  @Volatile
  var state: String? = null
    private set

  /** Another request, or closing, and an attempt under way stops. */
  @Volatile
  private var attempt = 0

  /** The computer's word for the attempt under way, and whether it has said it couldn't let this phone in. */
  @Volatile
  private var turnNow = ""
  @Volatile
  private var refused = false

  /** What this asks Android about connections came with Android 10. */
  val able: Boolean = Build.VERSION.SDK_INT >= 29 && manager != null && context.packageManager.hasSystemFeature(PackageManager.FEATURE_WIFI_DIRECT)

  /** What's in the way that you can do something about. Before Android 13, WiFi Direct goes by the permission for location. */
  fun isAllowedByAndroid(): Boolean {
    val needed = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.NEARBY_WIFI_DEVICES else Manifest.permission.ACCESS_FINE_LOCATION
    return context.checkSelfPermission(needed) == PackageManager.PERMISSION_GRANTED
  }

  private fun problem(): String? = when {
    !able -> "unable"
    !allowed() -> "off"
    !isAllowedByAndroid() -> "permission"
    (context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager).isWifiEnabled -> null
    else -> "wifi"
  }

  /** `turn` is the computer's own word for this try. `computer` is what it goes by on WiFi Direct. `mayRun`: it can be let onto a network of this phone's. `say` goes to it, whichever way it's connected by then. */
  fun open(turn: String, computer: String, mayRun: Boolean, tell: (JSONObject) -> Unit) {
    val mine = ++attempt
    turnNow = turn
    // It goes with every answer, so a late one isn't taken for another's.
    val say = { answer: JSONObject ->
      answer.put("turn", turn)
      synchronized(said) {
        // How it's going isn't worth saying again, only what came of it.
        if (answer.has("address") || answer.has("why")) said[answer.optString("t")] = answer
        saidAt = System.nanoTime()
      }
      tell(answer)
    }
    run {
      synchronized(said) { said.clear() }
      val why = problem() ?: if (computer.isBlank()) "failed" else null
      if (why != null) return@run say(answer().put("why", why))
      shut()
      if (mine != attempt) return@run
      become("opening")
      val failed = try {
        awake.acquire(JOIN_MS + STAY_UP_MS)
        join(mine, computer, mayRun, say)
      } catch (_: Exception) {
        "failed"
      }
      if (failed != null) {
        shut()
        if (mine == attempt) say(answer().put("why", failed))
      }
    }
  }

  /** The computer heard this phone ask, couldn't let it in, and is ready for another try: there's no use waiting for the answer. */
  fun again(turn: String) {
    if (turn == turnNow) refused = true
  }

  /** A computer is connected again, and may have missed what was said. */
  fun again(tell: (JSONObject) -> Unit) {
    val all = synchronized(said) {
      if (state == "on" || System.nanoTime() - saidAt < AGAIN_S * 1_000_000_000) said.values.toList() else emptyList()
    }
    all.forEach(tell)
  }

  fun close() {
    synchronized(said) { said.clear() }
    attempt++
    run(::shut)
  }

  fun shutDown() {
    close()
    run { letGo(spare) }
    worker.shutdown()
  }

  private fun answer() = JSONObject().put("t", "direct")

  private fun run(work: () -> Unit) {
    try {
      worker.execute(work)
    } catch (_: RejectedExecutionException) {
      // Closed.
    }
  }

  private fun become(now: String?) {
    if (state == now) return
    state = now
    changed()
  }

  /** Null when it's on, or why it isn't. */
  private fun join(mine: Int, computer: String, mayRun: Boolean, say: (JSONObject) -> Unit): String? {
    if (Build.VERSION.SDK_INT < 29) return "unable"
    val manager = manager ?: return "unable"
    val until = System.nanoTime() + JOIN_MS * 1_000_000
    val line = spare ?: manager.initialize(context.applicationContext, Looper.getMainLooper()) { spare = null } ?: return "failed"
    spare = null
    channel = line
    groupOf(manager, line)?.let { before ->
      // Another app's, such as one that's sending files: it isn't ours to end.
      if (!isSameName(before.owner?.deviceName, computer)) {
        channel = null
        line.close()
        return "busy"
      }
      // Left behind by a Leaf that was stopped.
      manager.removeGroup(line, null)
      Thread.sleep(LOOK_MS * 2)
    }

    val step = { text: String -> say(answer().put("step", text)) }
    var found = false
    var here: Inet4Address? = null
    var turn = 0
    while (here == null) {
      if (mine != attempt) return "failed"
      if (System.nanoTime() > until) return if (found) "reach" else "find"
      turn++
      step("looking for the computer try $turn")
      val there = look(mine, manager, line, computer, step)
      if (there != null) {
        found = true
        // So the computer lets nobody else in. Android only knows once it has begun looking.
        // As Quick Share does, this phone runs the network if it can: one that has only joined a network dozes between messages, more so once
        // it's locked. Every other try is the other way round.
        val run = mayRun && ranIt == (turn % 2 == 1)
        quietly { ownName(manager, line) }?.let { say(answer().put("called", it).put("runs", run)) }
        step(if (run) "found it and asking it onto a network here" else "found it and asking to connect")
        refused = false
        val code = ask { manager.connect(line, asking(there.deviceAddress, if (run) RUN_IT else JOIN_IT), it) }
        if (code != null) step("Android refused to connect code $code")
        else here = connect(mine, manager, line, mayRun, step)
        if (here == null) ask { manager.cancelConnect(line, it) }
      }
      if (there == null && blind) return "busy"
      if (here == null && mine == attempt) {
        // It gets itself ready afresh, maybe the other way round: some computers can only be found one way. If it said no itself, it has already.
        if (there == null || !refused) say(answer().put("other", true))
        Thread.sleep(REST_MS)
      }
    }

    // Any will do if that one's taken.
    val port = listen(mine, here, PORT).takeIf { it != 0 } ?: listen(mine, here, 0)
    if (port == 0 || mine != attempt) return "failed"
    become("on")
    alone = System.nanoTime()
    say(answer().put("address", "${here.hostAddress}:$port"))
    watch(mine)
    watchScreen(mine, step)
    worker.schedule({ if (mine == attempt) step(bands) }, RESAY_S, TimeUnit.SECONDS)
    sayDebugging(mine, here, say)
    return null
  }

  private var bands = ""

  /** Android wouldn't look at all, last time. */
  private var blind = false

  /** The computer, once it's found nearby, or null when it isn't within the time for that. */
  private fun look(mine: Int, manager: WifiP2pManager, line: WifiP2pManager.Channel, computer: String, step: (String) -> Unit): WifiP2pDevice? {
    val until = System.nanoTime() + FIND_MS * 1_000_000
    var seen = 0
    var round = 0
    var looked = false
    var last: Int? = null
    while (mine == attempt && System.nanoTime() < until) {
      // Where devices wait to be found, which is quicker, then everywhere, where one with a network of its own may be.
      val quick = round++ % 2 == 0 && Build.VERSION.SDK_INT >= 34 && quietly { manager.isChannelConstrainedDiscoverySupported } == true
      val refused = ask { if (quick && Build.VERSION.SDK_INT >= 34) manager.discoverPeersOnSocialChannels(line, it) else manager.discoverPeers(line, it) }
      if (refused != null) {
        if (refused != last) step("Android refused to look code $refused")
        last = refused
        // Something of before may be in the way.
        ask { manager.cancelConnect(line, it) }
        Thread.sleep(REST_MS)
        continue
      }
      looked = true
      // Android's own search goes quiet after a while, more so with the screen off, so it's started afresh.
      val enough = System.nanoTime() + ROUND_MS * 1_000_000
      while (mine == attempt && System.nanoTime() < enough) {
        Thread.sleep(LOOK_MS)
        val all = peersOf(manager, line)
        seen = maxOf(seen, all.size)
        all.firstOrNull { isSameName(it.deviceName, computer) }?.let { return it }
      }
      ask { manager.stopPeerDiscovery(line, it) }
    }
    if (looked) step("$seen nearby but not the computer")
    blind = !looked
    return null
  }

  /** This phone's address, once it's connected, or null when that didn't come of it. */
  private fun connect(mine: Int, manager: WifiP2pManager, line: WifiP2pManager.Channel, mayRun: Boolean, step: (String) -> Unit): Inet4Address? {
    var until = System.nanoTime() + CONNECT_MS * 1_000_000
    var joined = false
    while (mine == attempt && System.nanoTime() < until) {
      Thread.sleep(LOOK_MS)
      val group = groupOf(manager, line)
      if (group == null) {
        if (joined) return null.also { step("the connection went") }
        if (refused) return null.also { step("the computer said no") }
        continue
      }
      if (group.isGroupOwner && !mayRun) {
        // An older LeafDesk can't work that way.
        step("the wrong way round")
        ask { manager.removeGroup(line, it) }
        return null
      }
      // It's there before the computer is on it.
      if (group.isGroupOwner && group.clientList.isEmpty()) {
        if (refused) return null.also {
          step("the computer said no")
          ask { manager.removeGroup(line, it) }
        }
        continue
      }
      if (!joined) {
        ranIt = group.isGroupOwner
        step(if (ranIt) "connected and running the network" else "connected and waiting for an address")
        // Which bands both are on says a lot about how fast it'll be. A phone on two channels has to share its time between them.
        bands = "on ${group.frequency} MHz and its WiFi ${quietly(::ownFrequency) ?: "is on none"}"
        step(bands)
        joined = true
        until = System.nanoTime() + ADDRESS_MS * 1_000_000
      }
      group.`interface`?.let(::addressOn)?.let { return it }
    }
    if (mine != attempt) return null
    step(if (joined) "no address came" else "no answer from the computer")
    // One it runs may be there with nobody on it.
    if (joined || groupOf(manager, line) != null) ask { manager.removeGroup(line, it) }
    return null
  }

  /**
   * To connect with nothing to confirm, on a network that's forgotten after. `wish` is how much this phone wants to run it. A remembered one Android would try to
   * reopen by inviting the computer to it, which Windows always declines. Android has no way to ask for one that isn't, short of knowing the
   * network's name, so it's written into what the request is sent as: the number of the remembered network comes right after the wish to
   * run it. WinDrop found this out.
   */
  private fun asking(address: String, wish: Int): WifiP2pConfig {
    val plain = WifiP2pConfig().apply {
      deviceAddress = address
      wps.setup = WpsInfo.PBC
      groupOwnerIntent = MARK
    }
    val parcel = Parcel.obtain()
    try {
      plain.writeToParcel(parcel, 0)
      for (at in 0..parcel.dataSize() - 8 step 4) {
        parcel.setDataPosition(at)
        if (parcel.readInt() != MARK || parcel.readInt() != REMEMBERED) continue
        parcel.setDataPosition(at)
        parcel.writeInt(wish)
        parcel.writeInt(FORGOTTEN)
        parcel.setDataPosition(0)
        return WifiP2pConfig.CREATOR.createFromParcel(parcel)
      }
    } catch (_: RuntimeException) {
      // Another version of Android, then: it may still work the plain way.
    } finally {
      parcel.recycle()
    }
    return plain.apply { groupOwnerIntent = wish }
  }

  /** Either end may cut a name short, or change its case. */
  private fun isSameName(one: String?, other: String) =
    !one.isNullOrBlank() && other.isNotBlank() && (one.startsWith(other, ignoreCase = true) || other.startsWith(one, ignoreCase = true))

  /** What the phone's own WiFi is on, or null when it isn't on any. */
  private fun ownFrequency(): String? {
    @Suppress("DEPRECATION") // What came after has to be waited for, and says the same.
    val own = (context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager).connectionInfo?.frequency ?: return null
    return if (own > 0) "on $own" else null
  }

  private fun ownName(manager: WifiP2pManager, line: WifiP2pManager.Channel): String? {
    if (Build.VERSION.SDK_INT < 29) return null
    val found = CompletableFuture<String?>()
    manager.requestDeviceInfo(line) { found.complete(it?.deviceName) }
    return found.get(5, TimeUnit.SECONDS)?.ifBlank { null }
  }

  private fun peersOf(manager: WifiP2pManager, line: WifiP2pManager.Channel): Collection<WifiP2pDevice> {
    val found = CompletableFuture<Collection<WifiP2pDevice>>()
    manager.requestPeers(line) { found.complete(it?.deviceList.orEmpty()) }
    return found.get(5, TimeUnit.SECONDS)
  }

  /** For what can be done without. */
  private fun <T> quietly(look: () -> T?): T? = try {
    look()
  } catch (_: Exception) {
    null
  }

  /** Null when Android is on it, or its reason why not. */
  private fun ask(what: (WifiP2pManager.ActionListener) -> Unit): Int? {
    val asked = CompletableFuture<Int?>()
    what(object : WifiP2pManager.ActionListener {
      override fun onSuccess() {
        asked.complete(null)
      }

      override fun onFailure(reason: Int) {
        asked.complete(reason)
      }
    })
    return asked.get(10, TimeUnit.SECONDS)
  }

  /** Gives where it listens, or 0. */
  private fun listen(mine: Int, here: Inet4Address, port: Int): Int {
    val listening = CompletableFuture<Int>()
    // Failing later on, it's over. Failing now, another port may do.
    val failed = { if (!listening.complete(0) && listening.get() != 0 && mine == attempt) close() }
    val made = DeskServer(InetSocketAddress(here, port), callers, DeskWay.DIRECT, { listening.complete(it) }, failed)
    made.isDaemon = true
    server = made
    made.start()
    return listening.get(5, TimeUnit.SECONDS)
  }

  private fun groupOf(manager: WifiP2pManager, line: WifiP2pManager.Channel): WifiP2pGroup? {
    val found = CompletableFuture<WifiP2pGroup?>()
    manager.requestGroupInfo(line) { found.complete(it) }
    return found.get(5, TimeUnit.SECONDS)
  }

  private fun addressOn(name: String): Inet4Address? = try {
    NetworkInterface.getByName(name)?.inetAddresses?.toList()?.filterIsInstance<Inet4Address>()?.firstOrNull()
  } catch (_: java.net.SocketException) {
    null
  }

  /** Until nobody has been on it for a while. */
  private fun watch(mine: Int) {
    worker.schedule({
      if (mine == attempt && state == "on") {
        awake.acquire(STAY_UP_MS)
        if (callers.isAnyoneOn(DeskWay.DIRECT)) alone = System.nanoTime()
        if (System.nanoTime() - alone > ALONE_S * 1_000_000_000) shut() else watch(mine)
      }
    }, 5, TimeUnit.SECONDS)
  }

  private fun watchScreen(mine: Int, step: (String) -> Unit) {
    val hears = object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) {
        val said = if (intent.action == Intent.ACTION_SCREEN_OFF) "the screen went off" else "the screen came on"
        run { if (mine == attempt) step(said) }
      }
    }
    // Only Android itself can send these.
    context.applicationContext.registerReceiver(hears, IntentFilter(Intent.ACTION_SCREEN_OFF).apply { addAction(Intent.ACTION_SCREEN_ON) })
    screen = hears
  }

  private fun letGo(line: WifiP2pManager.Channel?) {
    if (line == null || spare !== line) return
    spare = null
    line.close()
  }

  private fun shut() {
    screen?.let { context.applicationContext.unregisterReceiver(it) }
    screen = null
    val ending = server
    server = null
    ending?.shutDown()
    channel?.let { line ->
      val done = CompletableFuture<Unit>()
      val listener = object : WifiP2pManager.ActionListener {
        override fun onSuccess() {
          done.complete(Unit)
        }

        override fun onFailure(reason: Int) {
          done.complete(Unit)
        }
      }
      try {
        // Still joining, it's called off; joined, it leaves.
        if (state == "opening") manager?.cancelConnect(line, null)
        manager?.removeGroup(line, listener)
        done.get(5, TimeUnit.SECONDS)
      } catch (_: Exception) {
        // It's gone already.
      }
      spare = line
      val closing = ++closings
      try {
        // Used and closed again in the meantime, it's kept from then.
        worker.schedule({ if (closing == closings) letGo(line) }, KEEP_S, TimeUnit.SECONDS)
      } catch (_: RejectedExecutionException) {
        // It's shutting down, and lets go of it by itself.
      }
    }
    channel = null
    become(null)
    if (awake.isHeld) awake.release()
  }

  /** Where Android's wireless debugging answers, which LeafDesk shows the phone's screen through. Only the phone itself can tell, and only if it's on. */
  private fun sayDebugging(mine: Int, here: Inet4Address, say: (JSONObject) -> Unit) {
    val nsd = context.getSystemService(Context.NSD_SERVICE) as? NsdManager ?: return
    val looking = object : NsdManager.DiscoveryListener {
      override fun onServiceFound(found: NsdServiceInfo) {
        @Suppress("DEPRECATION") // What came after needs Android 14.
        nsd.resolveService(found, object : NsdManager.ResolveListener {
          override fun onServiceResolved(it: NsdServiceInfo) {
            @Suppress("DEPRECATION")
            val at = it.host ?: return
            // Another phone on the same WiFi may have it on too.
            val own = try {
              NetworkInterface.getByInetAddress(at) != null
            } catch (_: java.net.SocketException) {
              false
            }
            if (own && mine == attempt) say(JSONObject().put("t", "adb").put("address", "${here.hostAddress}:${it.port}"))
          }

          override fun onResolveFailed(it: NsdServiceInfo, error: Int) = Unit
        })
      }

      override fun onServiceLost(lost: NsdServiceInfo) = Unit
      override fun onDiscoveryStarted(type: String) = Unit
      override fun onDiscoveryStopped(type: String) = Unit
      override fun onStartDiscoveryFailed(type: String, error: Int) = Unit
      override fun onStopDiscoveryFailed(type: String, error: Int) = Unit
    }
    try {
      nsd.discoverServices("_adb-tls-connect._tcp", NsdManager.PROTOCOL_DNS_SD, looking)
    } catch (_: Exception) {
      return
    }
    worker.schedule({
      try {
        nsd.stopServiceDiscovery(looking)
      } catch (_: IllegalArgumentException) {
        // It never started.
      }
    }, 6, TimeUnit.SECONDS)
  }
}
