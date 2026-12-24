package expo.modules.assistantmodule

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Leaf Assistant's engine (see [Understander]): takes a typed question and the names the app knows, and
 * answers with one intent from a fixed list plus the names it found. It has no network access (this module's
 * manifest asks for no permission), keeps nothing, and produces no text of its own.
 *
 * Voice questions: on-device speech recognition only (Android's own on-device recognizer, Android 13+ with an offline speech
 * pack). It is never given the network - if the phone can't recognise speech on-device, voice is simply unavailable.
 *
 * The optional embedding model ([EmbeddingModel]) ships inside the app as an asset; switching it on unpacks it to the app's
 * own files and loads it, switching it off deletes the copy.
 */
class AssistantModule : Module() {
  private val context: Context?
    get() = appContext.reactContext

  private fun modelFile(): File? = context?.let { File(it.filesDir, MODEL_FILE) }

  private var shippedSize = -1L

  /** The size of the model inside the app (0 when this build doesn't carry it); worked out once. */
  private fun shippedBytes(): Long {
    if (shippedSize < 0) shippedSize = measureShipped()
    return shippedSize
  }

  private fun measureShipped(): Long = try {
    context?.assets?.openFd(MODEL_FILE)?.use { it.length } ?: 0L
  } catch (_: Exception) {
    // A compressed asset has no file descriptor: count it by reading it through.
    try {
      context?.assets?.open(MODEL_FILE)?.use { input ->
        var total = 0L
        val buffer = ByteArray(64 * 1024)
        while (true) {
          val read = input.read(buffer)
          if (read < 0) break
          total += read
        }
        total
      } ?: 0L
    } catch (_: Exception) {
      0L
    }
  }

  /** When this version of Leaf was installed (epoch ms); 0 when Android won't say. */
  private fun installedAt(): Long = try {
    context?.let { it.packageManager.getPackageInfo(it.packageName, 0).lastUpdateTime } ?: 0L
  } catch (_: Exception) {
    0L
  }

  private val main = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null

  private fun onDeviceReady(): Boolean {
    val ctx = context ?: return false
    return Build.VERSION.SDK_INT >= 33 && SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx)
  }

  /** Stops and drops the recognizer (main thread). */
  private fun releaseRecognizer() {
    recognizer?.let {
      try {
        it.cancel()
        it.destroy()
      } catch (_: Exception) {
      }
    }
    recognizer = null
  }

  override fun definition() = ModuleDefinition {
    Name("AssistantModule")

    Events("onVoiceResult", "onVoiceEnd", "onVoiceError")

    /** Whether this phone can recognise speech without the network (Android 13+ with an on-device speech pack). */
    Function("voiceAvailable") { onDeviceReady() }

    /** Starts listening (the microphone permission must already be granted). Results arrive as onVoiceResult events; true when it started. */
    Function("startListening") { language: String ->
      val ctx = context ?: return@Function false
      if (!onDeviceReady()) return@Function false
      main.post {
        releaseRecognizer()
        if (Build.VERSION.SDK_INT < 33) return@post
        val created = SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
        recognizer = created
        created.setRecognitionListener(object : RecognitionListener {
          private fun text(bundle: Bundle?) = bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""
          override fun onReadyForSpeech(params: Bundle?) {}
          override fun onBeginningOfSpeech() {}
          override fun onRmsChanged(rmsdB: Float) {}
          override fun onBufferReceived(buffer: ByteArray?) {}
          override fun onEndOfSpeech() {
            sendEvent("onVoiceEnd", mapOf<String, Any>())
          }
          /** Heard, or failed: let go of the phone's speech service (unless a newer session has taken over). */
          private fun done() {
            main.post { if (recognizer === created) releaseRecognizer() }
          }
          override fun onError(error: Int) {
            done()
            sendEvent("onVoiceError", mapOf("code" to error))
          }
          override fun onResults(results: Bundle?) {
            done()
            sendEvent("onVoiceResult", mapOf("text" to text(results), "final" to true))
          }
          override fun onPartialResults(partialResults: Bundle?) {
            val t = text(partialResults)
            if (t.isNotEmpty()) sendEvent("onVoiceResult", mapOf("text" to t, "final" to false))
          }
          override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
          putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
          if (language.isNotEmpty()) putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
        }
        created.startListening(intent)
      }
      true
    }

    /** Stops listening and lets the recognizer finish what it heard. */
    Function("stopListening") {
      main.post { recognizer?.stopListening() }
      true
    }

    /** Stops listening and throws away what it heard. */
    Function("cancelListening") {
      main.post { releaseRecognizer() }
      true
    }

    OnDestroy {
      main.post { releaseRecognizer() }
    }

    Function("understand") { question: String, entitiesJson: String ->
      val entities = ArrayList<Entity>()
      val array = JSONArray(entitiesJson)
      for (i in 0 until array.length()) {
        val item = array.getJSONObject(i)
        val names = item.getJSONArray("names")
        entities.add(Entity(item.getString("kind"), item.getString("id"), List(names.length()) { names.getString(it) }))
      }
      val understood = Understander.understand(question, entities)
      val matches = JSONArray()
      for (m in understood.matches) {
        matches.put(JSONObject().put("kind", m.kind).put("id", m.id).put("name", m.name).put("score", m.score))
      }
      val alternatives = JSONArray()
      for ((intent, probability) in understood.alternatives) alternatives.put(JSONObject().put("intent", intent).put("probability", probability))
      JSONObject().put("intent", understood.intent).put("confidence", understood.confidence).put("matches", matches).put("via", understood.via).put("alternatives", alternatives).toString()
    }

    /** Whether this build carries the embedding model, whether it's unpacked, and whether it's loaded. */
    Function("embeddingState") {
      val file = modelFile()
      JSONObject()
        .put("shipped", shippedBytes())
        .put("unpacked", file?.exists() == true)
        .put("loaded", Understander.embedding != null)
        .toString()
    }

    /** Unpacks the model from the app (if it isn't already) and loads it. True when it's ready. */
    Function("enableEmbedding") {
      if (Understander.embedding != null) return@Function true
      val file = modelFile() ?: return@Function false
      val assets = context?.assets ?: return@Function false
      try {
        // Unpacked by an earlier version of Leaf: that one may have carried an older model.
        if (!file.exists() || file.length() == 0L || file.lastModified() < installedAt()) {
          val temp = File(file.parentFile, "$MODEL_FILE.part")
          assets.open(MODEL_FILE).use { input -> temp.outputStream().use { output -> input.copyTo(output) } }
          if (!temp.renameTo(file)) return@Function false
        }
        var model = EmbeddingModel.load(file)
        if (model == null) {
          // A damaged copy: unpack it again once.
          file.delete()
          val temp = File(file.parentFile, "$MODEL_FILE.part")
          assets.open(MODEL_FILE).use { input -> temp.outputStream().use { output -> input.copyTo(output) } }
          if (temp.renameTo(file)) model = EmbeddingModel.load(file)
        }
        Understander.embedding = model
        model != null
      } catch (_: Exception) {
        false
      }
    }

    /** Forgets the model and deletes the unpacked copy. */
    Function("disableEmbedding") {
      Understander.embedding = null
      modelFile()?.delete()
      true
    }
  }

  private companion object {
    const val MODEL_FILE = "leaf-embed.bin"
  }
}
