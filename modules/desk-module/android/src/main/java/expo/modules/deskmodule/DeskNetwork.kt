package expo.modules.deskmodule

import android.content.Context
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import java.net.Inet4Address
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

/**
 * The WiFi the server is on, and nothing but: it never listens on mobile data, and `onLeft` is called the moment this
 * network goes, so what was fine at home doesn't carry on in a cafe.
 */
class DeskNetwork(context: Context) {
  private val connectivity = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
  private val nsd = context.getSystemService(Context.NSD_SERVICE) as NsdManager
  private var watcher: ConnectivityManager.NetworkCallback? = null
  private var waiting: ConnectivityManager.NetworkCallback? = null
  private var announced: NsdManager.RegistrationListener? = null

  /** This phone's address on the WiFi, or null when it isn't on one. Waits a moment: never call on the main thread. */
  @Synchronized
  fun join(onLeft: () -> Unit): Inet4Address? {
    leave()
    val joined = CompletableFuture<Inet4Address>()
    var mine: Network? = null
    val callback = object : ConnectivityManager.NetworkCallback() {
      override fun onLinkPropertiesChanged(network: Network, properties: LinkProperties) {
        val address = properties.linkAddresses.map { it.address }.filterIsInstance<Inet4Address>().firstOrNull() ?: return
        if (mine == null && joined.complete(address)) mine = network
        // A new address on the same network: what's listening is on the old one.
        else if (mine == network && joined.getNow(null) != address) onLeft()
      }

      override fun onLost(network: Network) {
        if (mine == network) onLeft()
      }
    }
    connectivity.registerNetworkCallback(anyWifi(), callback)
    watcher = callback
    return try {
      joined.get(2, TimeUnit.SECONDS)
    } catch (_: Exception) {
      leave()
      null
    }
  }

  // Not the default request, which wants internet: a home network without any is still home.
  private fun anyWifi() = NetworkRequest.Builder()
    .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
    .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    .build()

  /** Says so for each WiFi the phone is on or joins from now on, once each. Android does the watching, so it costs nothing. */
  @Synchronized
  fun watch(onWifi: () -> Unit) {
    if (waiting != null) return
    val callback = object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) = onWifi()
    }
    connectivity.registerNetworkCallback(anyWifi(), callback)
    waiting = callback
  }

  @Synchronized
  fun unwatch() {
    waiting?.let(connectivity::unregisterNetworkCallback)
    waiting = null
  }

  /** Lets LeafDesk find the server. The name is new each time and says nothing about the phone. */
  @Synchronized
  fun announce(port: Int) {
    val service = NsdServiceInfo().apply {
      serviceName = java.util.UUID.randomUUID().toString().take(8)
      serviceType = "_leafdesk._tcp"
      setPort(port)
    }
    val listener = object : NsdManager.RegistrationListener {
      override fun onServiceRegistered(info: NsdServiceInfo) = Unit
      override fun onRegistrationFailed(info: NsdServiceInfo, error: Int) = Unit
      override fun onServiceUnregistered(info: NsdServiceInfo) = Unit
      override fun onUnregistrationFailed(info: NsdServiceInfo, error: Int) = Unit
    }
    nsd.registerService(service, NsdManager.PROTOCOL_DNS_SD, listener)
    announced = listener
  }

  @Synchronized
  fun leave() {
    watcher?.let(connectivity::unregisterNetworkCallback)
    watcher = null
    try {
      announced?.let(nsd::unregisterService)
    } catch (_: IllegalArgumentException) {
      // It never got registered.
    }
    announced = null
  }
}
