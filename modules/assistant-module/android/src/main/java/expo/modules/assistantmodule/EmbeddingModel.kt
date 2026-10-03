package expo.modules.assistantmodule

import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.text.Normalizer
import java.util.Locale
import kotlin.math.exp
import kotlin.math.sqrt

/** What the embedding model made of a question: the class it is nearest and how sure (0 to 1). */
class Classified(val intent: String, val probability: Double)

/**
 * Leaf Assistant's optional "embedding model": static word embeddings (a table with one 256-number row per word piece - no
 * neural network runs) and a small trained linear layer that turns the question's average row into one of a fixed list of
 * intents. The file is `leaf-embed.bin` (see [load] for the layout) and is unpacked from the app only when the user turns
 * the model on. Like the rest of the assistant it reads nothing but the question, and makes no text of its own.
 *
 * The tokenizer is BERT's (lower-case, accents stripped, punctuation split off, then greedy longest-match word pieces), which
 * is what the table was trained with; the result matches the reference implementation exactly.
 */
class EmbeddingModel private constructor(
  private val dim: Int,
  private val tokens: HashMap<String, Int>,
  private val data: ByteArray,
  private val scalesAt: Int,
  private val tableAt: Int,
  private val classes: List<String>,
  private val weights: FloatArray,
  private val bias: FloatArray,
) {
  private val unknownId = tokens["[UNK]"] ?: -1

  // ------------------------------------------------------------------------------------------------ tokenizer

  private fun isPunctuation(cp: Int): Boolean {
    if (cp in 33..47 || cp in 58..64 || cp in 91..96 || cp in 123..126) return true
    return when (Character.getType(cp).toByte()) {
      Character.CONNECTOR_PUNCTUATION, Character.DASH_PUNCTUATION, Character.START_PUNCTUATION, Character.END_PUNCTUATION,
      Character.INITIAL_QUOTE_PUNCTUATION, Character.FINAL_QUOTE_PUNCTUATION, Character.OTHER_PUNCTUATION -> true
      else -> false
    }
  }

  private fun isChinese(cp: Int): Boolean =
    cp in 0x4E00..0x9FFF || cp in 0x3400..0x4DBF || cp in 0x20000..0x2A6DF || cp in 0x2A700..0x2B73F ||
      cp in 0x2B740..0x2B81F || cp in 0x2B820..0x2CEAF || cp in 0xF900..0xFAFF || cp in 0x2F800..0x2FA1F

  /** Words and single punctuation marks, lower-cased with accents removed. */
  private fun basicTokens(text: String): List<String> {
    val cleaned = StringBuilder()
    text.codePoints().forEach { cp ->
      val type = Character.getType(cp)
      val control = type == Character.CONTROL.toInt() || type == Character.FORMAT.toInt()
      if (cp == 0 || cp == 0xFFFD || (control && cp != 9 && cp != 10 && cp != 13)) return@forEach
      if (Character.isWhitespace(cp) || Character.isSpaceChar(cp)) cleaned.append(' ')
      else if (isChinese(cp)) cleaned.append(' ').appendCodePoint(cp).append(' ')
      else cleaned.appendCodePoint(cp)
    }
    val folded = Normalizer.normalize(cleaned.toString().lowercase(Locale.ROOT), Normalizer.Form.NFD)
    val plain = StringBuilder()
    folded.codePoints().forEach { cp -> if (Character.getType(cp) != Character.NON_SPACING_MARK.toInt()) plain.appendCodePoint(cp) }

    val words = ArrayList<String>()
    for (chunk in plain.toString().split(Regex("\\s+"))) {
      if (chunk.isEmpty()) continue
      val current = StringBuilder()
      chunk.codePoints().forEach { cp ->
        if (isPunctuation(cp)) {
          if (current.isNotEmpty()) {
            words.add(current.toString())
            current.setLength(0)
          }
          words.add(String(Character.toChars(cp)))
        } else {
          current.appendCodePoint(cp)
        }
      }
      if (current.isNotEmpty()) words.add(current.toString())
    }
    return words
  }

  /** The word cut into the longest pieces the table knows ("##" marks a continuation); one unknown piece makes the whole word unknown. */
  private fun wordPieces(word: String, out: MutableList<Int>) {
    if (word.codePointCount(0, word.length) > 100) {
      out.add(unknownId)
      return
    }
    val found = ArrayList<Int>()
    var start = 0
    while (start < word.length) {
      var end = word.length
      var id: Int? = null
      while (start < end) {
        val piece = if (start > 0) "##" + word.substring(start, end) else word.substring(start, end)
        val hit = tokens[piece]
        if (hit != null) {
          id = hit
          break
        }
        end--
      }
      if (id == null) {
        out.add(unknownId)
        return
      }
      found.add(id)
      start = end
    }
    out.addAll(found)
  }

  // ------------------------------------------------------------------------------------------------ the model

  /** The question's average word-piece row, length 1 - or null when it has no known words. */
  private fun embed(text: String): FloatArray? {
    val ids = ArrayList<Int>()
    for (word in basicTokens(text)) wordPieces(word, ids)
    val sum = FloatArray(dim)
    var count = 0
    for (id in ids) {
      if (id == unknownId || id < 0) continue
      val scale = Float.fromBits(readInt(scalesAt + id * 4))
      val row = tableAt + id * dim
      for (j in 0 until dim) sum[j] += data[row + j] * scale
      count++
    }
    if (count == 0) return null
    var norm = 0.0
    for (j in 0 until dim) {
      sum[j] /= count
      norm += sum[j] * sum[j]
    }
    val length = sqrt(norm).toFloat()
    if (length > 0f) for (j in 0 until dim) sum[j] /= length
    return sum
  }

  private fun readInt(at: Int): Int =
    (data[at].toInt() and 0xFF) or ((data[at + 1].toInt() and 0xFF) shl 8) or ((data[at + 2].toInt() and 0xFF) shl 16) or ((data[at + 3].toInt() and 0xFF) shl 24)

  /** The nearest class for the question, or null when nothing in it is a known word. */
  fun classify(text: String): Classified? = classifyTop(text, 1).firstOrNull()

  /** The `k` nearest classes, most likely first, each with its probability; empty when nothing in the question is a known word. */
  fun classifyTop(text: String, k: Int): List<Classified> {
    val v = embed(text) ?: return emptyList()
    val n = classes.size
    val logits = DoubleArray(n)
    for (c in 0 until n) {
      var z = bias[c].toDouble()
      for (j in 0 until dim) z += v[j] * weights[j * n + c]
      logits[c] = z
    }
    var top = logits[0]
    for (c in 1 until n) if (logits[c] > top) top = logits[c]
    var total = 0.0
    for (c in 0 until n) {
      logits[c] = exp(logits[c] - top)
      total += logits[c]
    }
    return (0 until n).sortedByDescending { logits[it] }.take(k).map { Classified(classes[it], logits[it] / total) }
  }

  companion object {
    /**
     * Reads `leaf-embed.bin` (little-endian): "LEMB", version, dimension, word-piece count, class count; the class names
     * (1-byte length + UTF-8); the word pieces in id order (2-byte length + UTF-8); one float scale per word piece; the
     * int8 table (word pieces x dimension); the linear layer (dimension x classes, then one bias per class) as floats.
     * Null for a missing or damaged file.
     */
    fun load(file: File): EmbeddingModel? = try {
      val data = file.readBytes()
      val buffer = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN)
      if (data.size < 20 || String(data, 0, 4, Charsets.US_ASCII) != "LEMB") null
      else {
        buffer.position(4)
        val version = buffer.int
        val dim = buffer.int
        val vocab = buffer.int
        val classCount = buffer.int
        if (version != 1 || dim <= 0 || vocab <= 0 || classCount <= 0) null
        else {
          val classes = List(classCount) {
            val length = buffer.get().toInt() and 0xFF
            val name = String(data, buffer.position(), length, Charsets.UTF_8)
            buffer.position(buffer.position() + length)
            name
          }
          val tokens = HashMap<String, Int>(vocab * 2)
          for (id in 0 until vocab) {
            val length = buffer.short.toInt() and 0xFFFF
            tokens[String(data, buffer.position(), length, Charsets.UTF_8)] = id
            buffer.position(buffer.position() + length)
          }
          val scalesAt = buffer.position()
          val tableAt = scalesAt + vocab * 4
          buffer.position(tableAt + vocab * dim)
          val weights = FloatArray(dim * classCount)
          buffer.asFloatBuffer().get(weights)
          buffer.position(buffer.position() + weights.size * 4)
          val bias = FloatArray(classCount)
          buffer.asFloatBuffer().get(bias)
          EmbeddingModel(dim, tokens, data, scalesAt, tableAt, classes, weights, bias)
        }
      }
    } catch (_: Exception) {
      null
    }
  }
}
