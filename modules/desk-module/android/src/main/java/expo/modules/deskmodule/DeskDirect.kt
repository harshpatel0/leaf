package expo.modules.deskmodule

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.net.wifi.p2p.WifiP2pConfig
import android.net.wifi.p2p.WifiP2pDeviceList
import android.net.wifi.p2p.WifiP2pGroup
import android.net.wifi.p2p.WifiP2pManager
import android.os.Build
import android.os.Looper
import org.json.JSONObject
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit

/** To find the computer's network, join it and be given an address. LeafDesk waits a little longer (direct.rs). */
private const val JOIN_MS = 52_000L

/** For one try at joining, and between two. */
private const val TURN_MS = 15_000L
private const val REST_MS = 1500L
private const val AROUND_MS = 5000L

/** In MHz, 2.4 and 5 GHz. */
private val CHANNELS = 2412..5885

/** With nobody calling for this long, it closes: LeafDesk may have been shut, or carried off. */
private const val ALONE_S = 30L
private const val LOOK_MS = 500L

/** LeafDesk tries this one by itself (direct.rs), as Bluetooth may be gone by the time the phone could say. */
private const val PORT = 47126

/** An answer that may not have arrived is given again when the computer's back within this. */
private const val AGAIN_S = 60L
private val NAME = Regex("DIRECT-[A-Za-z0-9]{2}[A-Za-z0-9-]{0,23}")
private val PASSWORD = Regex("[A-Za-z0-9]{8,63}")

/**
 * The way in over WiFi Direct: a network a paired computer makes for this phone alone, told of over Bluetooth. The phone keeps its own
 * WiFi and mobile data. It uses a fair bit of battery, so it's only open while the computer needs it, and it closes by itself after.
 * It never turns WiFi on.
 */
@SuppressLint("MissingPermission") // `problem` is asked before anything here is used.
class DeskDirect(private val context: Context, private val callers: DeskCallers, private val allowed: () -> Boolean, private val changed: () -> Unit) {
  private val worker = Executors.newSingleThreadScheduledExecutor()
  private val manager = context.getSystemService(Context.WIFI_P2P_SERVICE) as? WifiP2pManager
  private var channel: WifiP2pManager.Channel? = null
  private var server: DeskServer? = null
  private var alone = 0L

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

  /** Joining a network by its name and password came with Android 10. */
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

  /** `frequency` is the channel it's probably on, or 0. `say` goes to the computer that asked, whichever way it's connected by then. */
  fun open(name: String, password: String, frequency: Int, tell: (JSONObject) -> Unit) {
    val mine = ++attempt
    // Its name goes with every answer, so a late one isn't taken for another's.
    val say = { answer: JSONObject ->
      answer.put("name", name)
      synchronized(said) {
        said[answer.optString("t")] = answer
        saidAt = System.nanoTime()
      }
      tell(answer)
    }
    run {
      synchronized(said) { said.clear() }
      val why = problem() ?: if (NAME.matches(name) && PASSWORD.matches(password)) null else "failed"
      if (why != null) return@run say(answer().put("why", why))
      shut()
      if (mine != attempt) return@run
      become("opening")
      val failed = try {
        join(mine, name, password, frequency, say)
      } catch (_: Exception) {
        "failed"
      }
      if (failed != null) {
        shut()
        if (mine == attempt) say(answer().put("why", failed))
      }
    }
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
  private fun join(mine: Int, name: String, password: String, frequency: Int, say: (JSONObject) -> Unit): String? {
    if (Build.VERSION.SDK_INT < 29) return "unable"
    val manager = manager ?: return "unable"
    val until = System.nanoTime() + JOIN_MS * 1_000_000
    val line = manager.initialize(context.applicationContext, Looper.getMainLooper(), null) ?: return "failed"
    channel = line
    // Left behind by a Leaf that was stopped.
    if (groupOf(manager, line)?.networkName?.endsWith("-LeafDesk") == true) {
      manager.removeGroup(line, null)
      Thread.sleep(LOOK_MS * 2)
    }
    // Another app's, such as one that's sending files: it isn't ours to end.
    if (groupOf(manager, line) != null) {
      channel = null
      line.close()
      return "busy"
    }
    val anywhere = WifiP2pConfig.Builder().setNetworkName(name).setPassphrase(password).build()
    // Told where to look, Android goes there first. Otherwise it can run out of time before it has been through every channel.
    val there = if (frequency !in CHANNELS) null else try {
      WifiP2pConfig.Builder().setNetworkName(name).setPassphrase(password).setGroupOperatingFrequency(frequency).build()
    } catch (_: IllegalArgumentException) {
      null
    }
    // Android looks for the network a few times, and says nothing when it gives up. It may also not be ready yet.
    var why = "reach"
    var here: Inet4Address? = null
    var turn = 0
    while (here == null) {
      if (mine != attempt) return "failed"
      if (System.nanoTime() > until) return why
      turn++
      // Every other time, as the computer could be wrong about it.
      val aimed = there != null && turn % 2 == 1
      val refused = ask(manager, line, if (aimed) there!! else anywhere)
      say(answer().put("step", if (refused == null) "joining try $turn${if (aimed) " at $frequency" else ""}" else "Android refused try $turn code $refused"))
      if (refused == WifiP2pManager.P2P_UNSUPPORTED) return "unable"
      if (refused != null) {
        why = if (refused == WifiP2pManager.BUSY) "busy" else "failed"
        Thread.sleep(REST_MS)
        continue
      }
      why = "reach"
      val enough = System.nanoTime() + TURN_MS * 1_000_000
      var joined = false
      var last: String? = null
      // Once it's in, all that's left is an address, so it isn't started over.
      while (here == null && mine == attempt && System.nanoTime() < (if (joined) until else minOf(enough, until))) {
        Thread.sleep(LOOK_MS)
        val now = quietly { progress(manager, line) }
        if (now != last && now != null) say(answer().put("step", "Android says $now"))
        last = now
        val group = groupOf(manager, line)?.takeIf { it.networkName == name } ?: continue
        if (!joined) say(answer().put("step", "in and waiting for an address"))
        joined = true
        here = group.`interface`?.let(::addressOn)
      }
      if (here == null && !joined) {
        manager.cancelConnect(line, null)
        Thread.sleep(REST_MS)
        // Once, for the diary: whether it can't be found, or won't have the phone.
        if (turn == 1 && mine == attempt) quietly { around(manager, line) }?.let { say(answer().put("step", it)) }
      }
    }

    // Any will do if that one's taken.
    val port = listen(mine, here, PORT).takeIf { it != 0 } ?: listen(mine, here, 0)
    if (port == 0 || mine != attempt) return "failed"
    become("on")
    alone = System.nanoTime()
    say(answer().put("address", "${here.hostAddress}:$port"))
    watch(mine)
    sayDebugging(mine, here, say)
    return null
  }

  /** For what's only said for the diary: joining goes on without it. */
  private fun quietly(look: () -> String?): String? = try {
    look()
  } catch (_: Exception) {
    null
  }

  /** How far Android has got, in its own word. */
  private fun progress(manager: WifiP2pManager, line: WifiP2pManager.Channel): String? {
    if (Build.VERSION.SDK_INT < 29) return null
    val found = CompletableFuture<String?>()
    @Suppress("DEPRECATION") // Nothing newer says this about WiFi Direct.
    manager.requestNetworkInfo(line) { found.complete(it.detailedState?.name?.lowercase()?.replace('_', ' ')) }
    return found.get(5, TimeUnit.SECONDS)
  }

  /** What has WiFi Direct nearby, counted, never named. Finding it also tells Android where it is, for the next try. */
  private fun around(manager: WifiP2pManager, line: WifiP2pManager.Channel): String {
    val asked = CompletableFuture<Int?>()
    manager.discoverPeers(line, object : WifiP2pManager.ActionListener {
      override fun onSuccess() {
        asked.complete(null)
      }

      override fun onFailure(reason: Int) {
        asked.complete(reason)
      }
    })
    asked.get(10, TimeUnit.SECONDS)?.let { return "looking around refused code $it" }
    Thread.sleep(AROUND_MS)
    val found = CompletableFuture<WifiP2pDeviceList?>()
    manager.requestPeers(line) { found.complete(it) }
    val all = found.get(5, TimeUnit.SECONDS)?.deviceList.orEmpty()
    manager.stopPeerDiscovery(line, null)
    return "sees ${all.size} nearby and ${all.count { it.isGroupOwner }} hosting"
  }

  /** Null when Android is on it, or its reason why not. */
  private fun ask(manager: WifiP2pManager, line: WifiP2pManager.Channel, config: WifiP2pConfig): Int? {
    val asked = CompletableFuture<Int?>()
    manager.connect(line, config, object : WifiP2pManager.ActionListener {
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
        if (callers.isAnyoneOn(DeskWay.DIRECT)) alone = System.nanoTime()
        if (System.nanoTime() - alone > ALONE_S * 1_000_000_000) shut() else watch(mine)
      }
    }, 5, TimeUnit.SECONDS)
  }

  private fun shut() {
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
      if (Build.VERSION.SDK_INT >= 27) line.close()
    }
    channel = null
    become(null)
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
