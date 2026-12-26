package expo.modules.deskmodule

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.net.wifi.p2p.WifiP2pConfig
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
private const val JOIN_MS = 38_000L

/** With nobody calling for this long, it closes: LeafDesk may have been shut, or carried off. */
private const val ALONE_S = 30L
private const val LOOK_MS = 500L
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

  /** `say` goes to the computer that asked, whichever way it's connected by then. */
  fun open(name: String, password: String, say: (JSONObject) -> Unit) {
    val mine = ++attempt
    run {
      val why = problem() ?: if (NAME.matches(name) && PASSWORD.matches(password)) null else "failed"
      if (why != null) return@run say(answer().put("why", why))
      shut()
      if (mine != attempt) return@run
      become("opening")
      val failed = try {
        join(mine, name, password, say)
      } catch (_: Exception) {
        "failed"
      }
      if (failed != null) {
        shut()
        if (mine == attempt) say(answer().put("why", failed))
      }
    }
  }

  fun close() {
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
  private fun join(mine: Int, name: String, password: String, say: (JSONObject) -> Unit): String? {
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
    val config = WifiP2pConfig.Builder().setNetworkName(name).setPassphrase(password).build()
    val asked = CompletableFuture<Int?>()
    manager.connect(line, config, object : WifiP2pManager.ActionListener {
      override fun onSuccess() {
        asked.complete(null)
      }

      override fun onFailure(reason: Int) {
        asked.complete(reason)
      }
    })
    when (asked.get(10, TimeUnit.SECONDS)) {
      null -> {}
      WifiP2pManager.BUSY -> return "busy"
      WifiP2pManager.P2P_UNSUPPORTED -> return "unable"
      else -> return "failed"
    }
    var here: Inet4Address? = null
    while (here == null) {
      if (mine != attempt) return "failed"
      if (System.nanoTime() > until) return "reach"
      Thread.sleep(LOOK_MS)
      here = groupOf(manager, line)?.takeIf { it.networkName == name }?.`interface`?.let(::addressOn)
    }

    val listening = CompletableFuture<Int>()
    val made = DeskServer(InetSocketAddress(here, 0), callers, DeskWay.DIRECT, { listening.complete(it) }, { listening.complete(0); close() })
    made.isDaemon = true
    server = made
    made.start()
    val port = listening.get(5, TimeUnit.SECONDS)
    if (port == 0 || mine != attempt) return "failed"
    become("on")
    alone = System.nanoTime()
    say(answer().put("address", "${here.hostAddress}:$port"))
    watch(mine)
    sayDebugging(mine, here, say)
    return null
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
