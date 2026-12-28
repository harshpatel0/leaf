package expo.modules.cardpacksmodule

import android.content.Context
import android.net.Uri
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.javascriptengine.IsolateStartupParameters
import androidx.javascriptengine.JavaScriptSandbox
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.zip.ZipInputStream

private const val RUN_MS = 2_000L
private const val CONNECT_MS = 5_000L
private const val IDLE_MS = 30_000L
private const val HEAP_BYTES = 32L * 1024 * 1024

/**
 * Card packs (docs/CARD_PACKS.md). A pack's code runs in androidx.javascriptengine: V8 in a sandboxed process of the WebView's,
 * handed nothing but the script. Each run has an isolate of its own, so nothing carries over, or from one pack to another.
 */
class CardPacksModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  /** One thread for every run: only one sandbox can be open, and a slow pack mustn't hold up other modules. */
  private val worker = Executors.newSingleThreadScheduledExecutor()
  private var sandbox: JavaScriptSandbox? = null
  private var idle: ScheduledFuture<*>? = null

  override fun definition() = ModuleDefinition {
    Name("CardPacksModule")

    OnDestroy {
      worker.execute { drop() }
      worker.shutdown()
    }

    Function("canRun") { -> Build.VERSION.SDK_INT >= 26 && JavaScriptSandbox.isSupported() }

    AsyncFunction("run") { script: String, maxChars: Int, promise: Promise ->
      worker.execute {
        if (Build.VERSION.SDK_INT < 26 || !JavaScriptSandbox.isSupported()) {
          promise.reject("ERR_NO_SANDBOX", "This phone can’t run a pack’s code.", null)
        } else {
          try {
            promise.resolve(run(script, maxChars))
          } catch (e: TimeoutException) {
            // There's no other sure way to stop a loop: the whole sandbox goes.
            drop()
            promise.reject("ERR_SLOW", "Its code took too long.", e)
          } catch (e: ExecutionException) {
            // Its own mistake, or too much memory. Either way the next run starts clean.
            drop()
            promise.reject("ERR_CODE", "Its code failed: ${e.cause?.message?.take(300) ?: "no reason given"}", e)
          } catch (e: Exception) {
            drop()
            promise.reject("ERR_SANDBOX", "Its code couldn’t be run.", e)
          }
        }
      }
    }

    AsyncFunction("unzip") { from: String, to: String, maxFiles: Int, maxBytes: Int ->
      unzip(Uri.parse(from), File(Uri.parse(to).path!!), maxFiles, maxBytes)
    }
  }

  @RequiresApi(26)
  private fun run(script: String, maxChars: Int): String {
    idle?.cancel(false)
    val box = sandbox
      ?: JavaScriptSandbox.createConnectedInstanceAsync(context.applicationContext).get(CONNECT_MS, TimeUnit.MILLISECONDS).also { sandbox = it }
    val limits = IsolateStartupParameters()
    if (box.isFeatureSupported(JavaScriptSandbox.JS_FEATURE_ISOLATE_MAX_HEAP_SIZE)) limits.maxHeapSizeBytes = HEAP_BYTES
    val isolate = box.createIsolate(limits)
    try {
      val answer = isolate.evaluateJavaScriptAsync(script).get(RUN_MS, TimeUnit.MILLISECONDS)
      return answer.takeIf { it.length <= maxChars } ?: throw ExecutionException(IllegalStateException("Its answer is too big."))
    } finally {
      runCatching { isolate.close() }
      idle = worker.schedule(Runnable { drop() }, IDLE_MS, TimeUnit.MILLISECONDS)
    }
  }

  private fun drop() {
    if (Build.VERSION.SDK_INT >= 26) runCatching { sandbox?.close() }
    sandbox = null
  }

  /** Names are kept to plain ones, so nothing can be written outside the folder. */
  private fun unzip(from: Uri, to: File, maxFiles: Int, maxBytes: Int): List<String> {
    val plain = Regex("[A-Za-z0-9_-][A-Za-z0-9_.-]*(/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*")
    val names = mutableListOf<String>()
    var total = 0L
    val input = context.contentResolver.openInputStream(from) ?: error("The file couldn’t be opened.")
    ZipInputStream(input.buffered()).use { zip ->
      val buffer = ByteArray(16 * 1024)
      while (true) {
        val entry = zip.nextEntry ?: break
        val name = entry.name
        // What macOS adds to a zip.
        if (entry.isDirectory || name.startsWith("__MACOSX/") || name.substringAfterLast('/') == ".DS_Store") continue
        require(plain.matches(name)) { "It has a file with a name Leaf doesn’t take: ${name.take(80)}" }
        require(names.size < maxFiles) { "It has too many files." }
        val file = File(to, name)
        require(file.canonicalPath.startsWith(to.canonicalPath + File.separator)) { "It has a file that would land outside the pack." }
        file.parentFile?.mkdirs()
        file.outputStream().use { out ->
          while (true) {
            val read = zip.read(buffer)
            if (read < 0) break
            total += read
            require(total <= maxBytes) { "It’s too big." }
            out.write(buffer, 0, read)
          }
        }
        names.add(name)
      }
    }
    return names
  }
}
