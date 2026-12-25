package expo.modules.appcardsmodule

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ProviderInfo
import android.database.ContentObserver
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

private const val ACTION = "com.harshpatel.leaf.action.CARDS"
private const val METHOD = "leaf"
private const val EVENT_CHANGED = "onCardsChanged"

/** Questions one app can have open at once. A call into an app that hangs can't be taken back, so they mustn't pile up. */
private const val MAX_OPEN = 4

/**
 * Cards from other apps (docs/EXTERNAL_CARDS.md): an app offers them through an exported content provider with the CARDS action,
 * and answers `call("leaf", path)` with XML. Which apps are trusted is up to JS; this makes sure a question only reaches the app
 * that was trusted, by its package and its signature.
 */
class AppCardsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val open = ConcurrentHashMap<String, AtomicInteger>()
  private val observers = HashMap<String, ContentObserver>()

  override fun definition() = ModuleDefinition {
    Name("AppCardsModule")

    Events(EVENT_CHANGED)

    OnDestroy { watch(emptyList()) }

    AsyncFunction("list") Coroutine { ->
      withContext(Dispatchers.IO) { list() }
    }

    // Off the modules' shared queue: starting the other app can take a moment.
    AsyncFunction("ask") Coroutine { packageName: String, certificate: String, path: String, json: String, maxChars: Int ->
      withContext(Dispatchers.IO) { ask(packageName, certificate, path, json, maxChars) }
    }

    AsyncFunction("copyPicture") Coroutine { packageName: String, certificate: String, uri: String, file: String, maxBytes: Int ->
      withContext(Dispatchers.IO) { copyPicture(packageName, certificate, Uri.parse(uri), File(Uri.parse(file).path!!), maxBytes) }
    }

    Function("watch") { packageNames: List<String> -> watch(packageNames) }
  }

  // ------------------------------------------------------------------ which apps

  private fun providers(packageName: String? = null): List<ProviderInfo> =
    context.packageManager.queryIntentContentProviders(Intent(ACTION).setPackage(packageName), 0)
      .mapNotNull { it.providerInfo }
      .filter { it.exported && !it.authority.isNullOrEmpty() && it.packageName != context.packageName }

  private fun authorityOf(provider: ProviderInfo) = provider.authority.split(';').first()

  private fun list(): List<Map<String, Any?>> = try {
    val packages = context.packageManager
    providers().distinctBy { it.packageName }.mapNotNull { provider ->
      val certificate = certificateOf(provider.packageName) ?: return@mapNotNull null
      val label = provider.applicationInfo.loadLabel(packages).toString().replace(Regex("\\s+"), " ").trim().take(60)
      mapOf("packageName" to provider.packageName, "label" to label.ifEmpty { provider.packageName }, "certificate" to certificate)
    }.sortedBy { (it["label"] as String).lowercase() }
  } catch (_: Exception) {
    emptyList()
  }

  private fun sha256(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes)
  private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }

  /** The certificate (or, for the few apps with several, all of them) that says who signed an app. */
  @Suppress("DEPRECATION")
  private fun certificateOf(packageName: String): String? = try {
    val packages = context.packageManager
    val signers = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      packages.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo?.apkContentsSigners
    } else {
      packages.getPackageInfo(packageName, PackageManager.GET_SIGNATURES).signatures
    }
    signers?.map { hex(sha256(it.toByteArray())) }?.sorted()?.joinToString("+")?.ifEmpty { null }
  } catch (_: PackageManager.NameNotFoundException) {
    null
  }

  /** Still signed by whoever signed the one that was trusted. Android also vouches for a key that was properly replaced by a newer one. */
  private fun isSignedBy(packageName: String, certificate: String): Boolean {
    if (certificateOf(packageName) == certificate) return true
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P || !Regex("[0-9a-f]{64}").matches(certificate)) return false
    val bytes = certificate.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
    return context.packageManager.hasSigningCertificate(packageName, bytes, PackageManager.CERT_INPUT_SHA256)
  }

  // ------------------------------------------------------------------ asking one

  private fun answer(state: String, xml: String? = null): Map<String, Any?> = mapOf("state" to state, "xml" to xml)

  /** Runs `question` unless the app already has too many open. */
  private fun <T> inTurn(packageName: String, busy: T, question: () -> T): T {
    val count = open.getOrPut(packageName) { AtomicInteger() }
    if (count.incrementAndGet() > MAX_OPEN) {
      count.decrementAndGet()
      return busy
    }
    try {
      return question()
    } finally {
      count.decrementAndGet()
    }
  }

  private fun ask(packageName: String, certificate: String, path: String, json: String, maxChars: Int): Map<String, Any?> =
    inTurn(packageName, answer("busy")) {
      try {
        val provider = providers(packageName).firstOrNull()
        when {
          provider == null -> answer("missing")
          !isSignedBy(packageName, certificate) -> answer("changed")
          else -> {
            // Unstable: if the app dies while answering, Android would otherwise take Leaf down with it.
            val client = context.contentResolver.acquireUnstableContentProviderClient(authorityOf(provider))
            val xml = client?.use { it.call(METHOD, path, Bundle().apply { putString("json", json) })?.getString("xml") }
            when {
              xml == null -> answer("failed")
              xml.length > maxChars -> answer("big")
              else -> answer("ok", xml)
            }
          }
        }
      } catch (_: SecurityException) {
        answer("refused")
      } catch (_: Exception) {
        answer("failed")
      }
    }

  private fun copyPicture(packageName: String, certificate: String, uri: Uri, file: File, maxBytes: Int): Boolean =
    inTurn(packageName, false) {
      try {
        val authority = uri.authority
        // Only the app's own: not one it points at in another app, or a file.
        val owner = if (uri.scheme == "content" && authority != null) context.packageManager.resolveContentProvider(authority, 0)?.packageName else null
        if (owner != packageName || !isSignedBy(packageName, certificate)) return@inTurn false
        val client = context.contentResolver.acquireUnstableContentProviderClient(authority!!) ?: return@inTurn false
        val copied = client.use { provider ->
          val source = provider.openFile(uri, "r") ?: return@use false
          android.os.ParcelFileDescriptor.AutoCloseInputStream(source).use { input ->
            file.outputStream().use { output ->
              val buffer = ByteArray(16 * 1024)
              var size = 0
              var picture = false
              while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                if (size == 0) picture = isPicture(buffer, read)
                size += read
                if (!picture || size > maxBytes) return@use false
                output.write(buffer, 0, read)
              }
              picture
            }
          }
        }
        if (!copied) file.delete()
        copied
      } catch (_: Exception) {
        file.delete()
        false
      }
    }

  /** PNG, JPEG, GIF or WebP, by how the file starts. */
  private fun isPicture(bytes: ByteArray, size: Int): Boolean {
    fun starts(at: Int, vararg values: Int) = size >= at + values.size && values.indices.all { bytes[at + it] == values[it].toByte() }
    return starts(0, 0x89, 0x50, 0x4E, 0x47) || starts(0, 0xFF, 0xD8, 0xFF) || starts(0, 0x47, 0x49, 0x46, 0x38) ||
      (starts(0, 0x52, 0x49, 0x46, 0x46) && starts(8, 0x57, 0x45, 0x42, 0x50))
  }

  // ------------------------------------------------------------------ news from them

  private fun watch(packageNames: List<String>) = synchronized(observers) {
    val resolver = appContext.reactContext?.contentResolver ?: return@synchronized
    // All again each time: an app that was removed and put back has to be listened to anew.
    observers.values.forEach { resolver.unregisterContentObserver(it) }
    observers.clear()
    for (packageName in packageNames.distinct()) {
      try {
        val provider = providers(packageName).firstOrNull() ?: continue
        val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
          override fun onChange(selfChange: Boolean, uri: Uri?) {
            sendEvent(EVENT_CHANGED, mapOf("packageName" to packageName, "path" to (uri?.path ?: "").trim('/')))
          }
        }
        resolver.registerContentObserver(Uri.parse("content://${authorityOf(provider)}"), true, observer)
        observers[packageName] = observer
      } catch (_: Exception) {
        // Just not listened to: its cards are still asked for when they're due.
      }
    }
  }
}
