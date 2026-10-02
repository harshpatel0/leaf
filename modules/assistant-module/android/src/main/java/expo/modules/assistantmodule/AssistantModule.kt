package expo.modules.assistantmodule

import android.content.Context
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

  override fun definition() = ModuleDefinition {
    Name("AssistantModule")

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
      JSONObject().put("intent", understood.intent).put("confidence", understood.confidence).put("matches", matches).put("via", understood.via).toString()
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
        if (!file.exists() || file.length() == 0L) {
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
