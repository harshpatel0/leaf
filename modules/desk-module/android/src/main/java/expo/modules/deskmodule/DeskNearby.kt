package expo.modules.deskmodule

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothGattServer
import android.bluetooth.BluetoothGattServerCallback
import android.bluetooth.BluetoothGattService
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothStatusCodes
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.ParcelUuid
import android.os.PowerManager
import java.io.IOException
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/** The same in desktop/core/src/nearby.rs. */
private val SERVICE: UUID = UUID.fromString("9b0c1f5e-6a3d-4c57-8e21-5d1c7f0a4e10")
private val TO_PHONE: UUID = UUID.fromString("9b0c1f5e-6a3d-4c57-8e21-5d1c7f0a4e11")
private val TO_COMPUTER: UUID = UUID.fromString("9b0c1f5e-6a3d-4c57-8e21-5d1c7f0a4e12")

/** Bluetooth's own: whether a computer wants to be told of new values. */
private val WANTS: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")

private const val SMALLEST_MTU = 23
private const val LONGEST_VALUE = 512

/** For a device that has connected to turn out to be a computer. Reading what's on offer can take one most of a minute. */
private const val PROVE_WITHIN_S = 90L

/** Long enough to deal with one thing, and short enough not to matter to the battery. */
private const val STAY_UP_MS = 2000L

/** Pieces kept in case the computer asks for them again. The same in desktop/core/src/stream.rs. */
private const val REMEMBERED = 2048

/** Android may be too busy to take a piece. It's offered again after a while, up to so many times in a row. */
private const val OFFER_AGAIN_MS = 60L
private const val OFFERS = 100

/**
 * The way in over Bluetooth, for small things while there's no WiFi between you. The phone says it's nearby, quietly and at the
 * lowest power, and paired computers call. It never looks for anything itself, and never turns Bluetooth on.
 */
@SuppressLint("MissingPermission") // `allowed` is asked before anything here is used.
class DeskNearby(private val context: Context, private val callers: DeskCallers, private val phoneKey: () -> ByteArray, private val wanted: () -> Boolean, private val changed: () -> Unit) {
  private val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
  private val worker = Executors.newSingleThreadScheduledExecutor()
  private val wires = ConcurrentHashMap<String, Wire>()
  private var server: BluetoothGattServer? = null
  private var toComputer: BluetoothGattCharacteristic? = null
  private var saying: AdvertiseCallback? = null
  private var again: ScheduledFuture<*>? = null
  private var on = false

  /** With the phone locked, its processor may sleep between being told something and dealing with it. */
  private val awake = (context.getSystemService(Context.POWER_SERVICE) as PowerManager)
    .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "leaf:desk").apply { setReferenceCounted(false) }

  private fun stayUp() = awake.acquire(STAY_UP_MS)

  /** Why it isn't working although it's switched on: `off` (Bluetooth is), `permission` or `failed`. */
  @Volatile
  var problem: String? = null
    private set

  private val stateChanges = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = refresh()
  }

  /** What it does is done on `worker`, one thing at a time. */
  private inner class Wire(val device: BluetoothDevice) : DeskWire {
    override val way = DeskWay.BLUETOOTH
    override val asks = true
    val stream = DeskStream()

    @Volatile
    var mtu = SMALLEST_MTU
    private val waiting = ArrayDeque<ByteArray>()

    /** The one Android has, or null while it has none. */
    private var out: ByteArray? = null
    private var refused = 0
    private var ending = false
    private var gone = false

    /** Of the next piece, once they're numbered, and what the last few were. */
    private var number = -1
    private val sent = LinkedHashMap<Int, ByteArray>()

    override fun send(frame: ByteArray) = later {
      cut(frame)
      next()
    }

    override fun wake() {
      stayUp()
      later(::next)
    }

    override fun number() = later { number = 0 }

    override fun again(gaps: List<Pair<Int, Int>>) = later {
      // In front, in their order. One that's too old is gone, and the computer hangs up.
      val numbers = gaps.flatMap { (from, count) -> (0 until count.coerceAtMost(REMEMBERED)).map { (from + it) and 0xffff } }
      numbers.take(REMEMBERED).asReversed().forEach { sent[it]?.let(waiting::addFirst) }
      next()
    }

    private fun cut(frame: ByteArray) {
      // Three bytes of each are Bluetooth's.
      val most = minOf(mtu - 3, LONGEST_VALUE)
      if (number < 0) {
        waiting.addAll(DeskStream.cut(frame, most))
        return
      }
      for (piece in DeskStream.cut(frame, most - 2)) {
        val whole = byteArrayOf((number shr 8).toByte(), number.toByte()) + piece
        waiting.addLast(whole)
        sent[number] = whole
        if (sent.size > REMEMBERED) sent.remove(sent.keys.first())
        number = (number + 1) and 0xffff
      }
    }

    /** One at a time: Android says when the last has gone. */
    private fun next() {
      if (gone || out != null) return
      if (waiting.isEmpty()) {
        try {
          callers.next(this)?.forEach(::cut)
        } catch (_: Exception) {
          return drop()
        }
      }
      val piece = waiting.removeFirstOrNull() ?: return if (ending) drop() else Unit
      stayUp()
      out = piece
      if (tell(device, piece)) refused = 0 else offerAgain()
    }

    private fun offerAgain() {
      if (++refused > OFFERS) return drop()
      try {
        worker.schedule({
          out?.let(waiting::addFirst)
          out = null
          next()
        }, OFFER_AGAIN_MS, TimeUnit.MILLISECONDS)
      } catch (_: RejectedExecutionException) {
        // Leaf is closing.
      }
    }

    fun sent(well: Boolean) {
      if (out == null) return
      if (well) {
        out = null
        return next()
      }
      // It may or may not have got there. A computer that goes by numbers doesn't mind having it twice.
      if (number < 0) drop() else offerAgain()
    }

    override fun drop() {
      gone = true
      wires.remove(device.address, this)
      callers.closed(this)
      try {
        server?.cancelConnection(device)
      } catch (_: Exception) {
        // It had gone already.
      }
    }

    override fun hangUp() = later {
      ending = true
      next()
    }
  }

  private fun tell(device: BluetoothDevice, value: ByteArray): Boolean {
    val on = server ?: return false
    val line = toComputer ?: return false
    return try {
      if (Build.VERSION.SDK_INT >= 33) {
        on.notifyCharacteristicChanged(device, line, false, value) == BluetoothStatusCodes.SUCCESS
      } else {
        @Suppress("DEPRECATION")
        synchronized(line) {
          line.value = value
          on.notifyCharacteristicChanged(device, line, false)
        }
      }
    } catch (_: Exception) {
      false
    }
  }

  /** Bluetooth calls these one at a time. What they lead to is done elsewhere, in order, so it's never kept waiting. */
  private val calls = object : BluetoothGattServerCallback() {
    override fun onServiceAdded(status: Int, service: BluetoothGattService) = later {
      if (status == BluetoothGatt.GATT_SUCCESS) say() else fail("failed")
    }

    // Also called for things that have nothing to do with this, such as a watch, so a caller only counts once it wants to be told things.
    override fun onConnectionStateChange(device: BluetoothDevice, status: Int, state: Int) {
      if (state == BluetoothProfile.STATE_CONNECTED) hold(device)
      if (state == BluetoothProfile.STATE_DISCONNECTED) {
        sizes.remove(device.address)
        later { wires.remove(device.address)?.let(callers::closed) }
      }
    }

    override fun onMtuChanged(device: BluetoothDevice, mtu: Int) {
      sizes[device.address] = mtu
      wires[device.address]?.mtu = mtu
    }

    override fun onDescriptorWriteRequest(device: BluetoothDevice, id: Int, descriptor: BluetoothGattDescriptor, prepared: Boolean, answer: Boolean, offset: Int, value: ByteArray) {
      val good = descriptor.uuid == WANTS && !prepared && offset == 0
      if (answer) server?.sendResponse(device, id, if (good) BluetoothGatt.GATT_SUCCESS else BluetoothGatt.GATT_REQUEST_NOT_SUPPORTED, 0, null)
      if (!good) return
      if (!value.contentEquals(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)) return
      later {
        wires.remove(device.address)?.let(callers::closed)
        val wire = Wire(device).also { it.mtu = sizes[device.address] ?: SMALLEST_MTU }
        wires[device.address] = wire
        // Pairing is only over WiFi.
        callers.opened(wire, DeskMode.SESSION)
      }
    }

    override fun onDescriptorReadRequest(device: BluetoothDevice, id: Int, offset: Int, descriptor: BluetoothGattDescriptor) {
      val value = if (wires.containsKey(device.address)) BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE else BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE
      server?.sendResponse(device, id, BluetoothGatt.GATT_SUCCESS, 0, value)
    }

    override fun onCharacteristicWriteRequest(device: BluetoothDevice, id: Int, line: BluetoothGattCharacteristic, prepared: Boolean, answer: Boolean, offset: Int, value: ByteArray) {
      val good = line.uuid == TO_PHONE && !prepared && offset == 0
      if (answer) server?.sendResponse(device, id, if (good) BluetoothGatt.GATT_SUCCESS else BluetoothGatt.GATT_REQUEST_NOT_SUPPORTED, 0, null)
      if (!good) return
      stayUp()
      later {
        val wire = wires[device.address] ?: return@later
        try {
          wire.stream.add(value).forEach { callers.heard(wire, it) }
        } catch (_: IOException) {
          wire.drop()
        }
      }
    }

    override fun onNotificationSent(device: BluetoothDevice, status: Int) {
      later { wires[device.address]?.sent(status == BluetoothGatt.GATT_SUCCESS) }
    }
  }

  /**
   * Says Leaf wants this connection. Android may drop one that no app has asked for, and a computer that called hasn't been asked for.
   * Computers are never paired with in Android's own settings, so a watch or a headset is left alone.
   */
  private fun hold(device: BluetoothDevice) = later {
    try {
      if (device.bondState != BluetoothDevice.BOND_NONE) return@later
      server?.connect(device, false)
      val since = System.nanoTime().also { holds[device.address] = it }
      // It was something else after all. This only lets go of it here.
      worker.schedule({ if (holds.remove(device.address, since) && !wires.containsKey(device.address)) server?.cancelConnection(device) }, PROVE_WITHIN_S, TimeUnit.SECONDS)
    } catch (_: Exception) {
      // Bluetooth went off.
    }
  }

  /** Since when each has been held. */
  private val holds = ConcurrentHashMap<String, Long>()

  /** What each device can take at once, which may be agreed before it counts as a caller. */
  private val sizes = ConcurrentHashMap<String, Int>()

  private fun later(work: () -> Unit) {
    try {
      worker.execute(work)
    } catch (_: RejectedExecutionException) {
      // Leaf is closing.
    }
  }

  private fun allowed(): Boolean = Build.VERSION.SDK_INT < 31 ||
    listOf(Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT).all { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }

  /** Starts, stops or starts again, to fit what's wanted and whether Bluetooth is on. */
  fun refresh(): Unit = later {
    if (!wanted()) {
      if (on) context.unregisterReceiver(stateChanges)
      on = false
      end()
      problem = null
      return@later changed()
    }
    if (!on) {
      context.registerReceiver(stateChanges, IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED))
      on = true
    }
    when {
      !allowed() -> fail("permission")
      manager?.adapter?.isEnabled != true -> fail("off")
      server != null -> changed()
      else -> open()
    }
  }

  private fun open() {
    problem = null
    val line = BluetoothGattCharacteristic(TO_COMPUTER, BluetoothGattCharacteristic.PROPERTY_NOTIFY, 0)
    line.addDescriptor(BluetoothGattDescriptor(WANTS, BluetoothGattDescriptor.PERMISSION_READ or BluetoothGattDescriptor.PERMISSION_WRITE))
    val service = BluetoothGattService(SERVICE, BluetoothGattService.SERVICE_TYPE_PRIMARY)
    // Without an answer is what computers use: Android throws answers away while it has a lot to send. With one is for a LeafDesk from before that.
    val ways = BluetoothGattCharacteristic.PROPERTY_WRITE or BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE
    service.addCharacteristic(BluetoothGattCharacteristic(TO_PHONE, ways, BluetoothGattCharacteristic.PERMISSION_WRITE))
    service.addCharacteristic(line)
    toComputer = line
    server = manager?.openGattServer(context, calls)
    if (server?.addService(service) != true) fail("failed")
  }

  /** Says it's nearby, and again under another name before this one has lasted too long. */
  private fun say() {
    if (server == null) return
    hush()
    val speaker = manager?.adapter?.bluetoothLeAdvertiser ?: return fail("failed")
    val settings = AdvertiseSettings.Builder()
      .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_POWER)
      .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
      .setConnectable(true)
      .build()
    val service = ParcelUuid(SERVICE)
    val now = System.currentTimeMillis()
    // As much as fits in one. A second one is something computers may miss.
    val said = AdvertiseData.Builder().addServiceData(service, DeskTag.at(phoneKey(), now)).build()
    val callback = object : AdvertiseCallback() {
      override fun onStartSuccess(settings: AdvertiseSettings) = Unit
      override fun onStartFailure(error: Int) = later { fail("failed") }
    }
    saying = callback
    speaker.startAdvertising(settings, said, callback)
    again = worker.schedule(::say, DeskTag.LASTS_MS - now % DeskTag.LASTS_MS, TimeUnit.MILLISECONDS)
    changed()
  }

  private fun hush() {
    again?.cancel(false)
    again = null
    saying?.let {
      try {
        manager?.adapter?.bluetoothLeAdvertiser?.stopAdvertising(it)
      } catch (_: Exception) {
        // Bluetooth went off, and took it along.
      }
    }
    saying = null
  }

  private fun fail(why: String) {
    end()
    problem = why
    changed()
  }

  private fun end() {
    hush()
    wires.values.toList().forEach { it.drop() }
    try {
      server?.close()
    } catch (_: Exception) {
      // As above.
    }
    server = null
    toComputer = null
  }

  fun shutDown() {
    later {
      if (on) context.unregisterReceiver(stateChanges)
      on = false
      end()
    }
    worker.shutdown()
  }
}
