package expo.modules.dictionarymodule

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.FilterInputStream
import java.io.InputStream
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.text.Normalizer
import java.util.concurrent.ConcurrentHashMap

private const val DIR = "dictionary"
/** Field and sense separators in a pack's lines (control characters, so no word or gloss contains them). */
private const val FIELD = '\u0009'
private const val SENSE = '\u001f'
/** A pack's format: older ones are not read (the card offers to update them). */
private const val PACK_VERSION = 1
private const val MAX_SENSES = 10
private const val MAX_GLOSS = 220
/** Parts of speech that aren't words to learn. */
private val SKIP_POS = setOf("character", "symbol", "punct", "punctuation", "affix", "prefix", "suffix", "infix", "circumfix", "interfix", "root", "contraction")
private const val PROGRESS_GAP_MS = 150L
private val LEADING_CONTEXT = Regex("^\\([^)]*\\)\\s*")
private val LIST_SPLIT = Regex("[,;]\\s*")
/** Tags that make a sense explicit (they lead its bracketed context, so they're never cut off). */
private val EXPLICIT_TAGS = setOf("vulgar", "offensive", "derogatory", "slur", "obscene", "profane", "ethnic slur", "pejorative", "sexual", "taboo")
private val MARKS = Regex("\\p{M}+")

/** One word of a pack, with what's needed to match it. */
private class Entry(
  val word: String,
  val wordNorm: String,
  val pos: String,
  val roman: String,
  val romanNorm: String,
  val ipa: String,
  val senses: List<String>,
)

private class Cancelled : Exception()

/**
 * Offline dictionaries. A pack is one language's Wiktionary entries (from kaikki.org's JSON dumps: every word with its
 * English meanings, romanisation and pronunciation), downloaded once, boiled down to a compact line file, and searched in
 * memory - by the word, or by English, which finds every word whose meaning matches (the senses listed apart: "hot" the
 * temperature, "hot" the spice). Heavy work (hundreds of MB of JSON) happens here so the app stays smooth.
 */
class DictionaryModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val dir: File
    get() = File(context.filesDir, DIR).apply { mkdirs() }

  private val loaded = ConcurrentHashMap<String, List<Entry>>()
  private val cancelled = ConcurrentHashMap.newKeySet<String>()
  private val installing = ConcurrentHashMap.newKeySet<String>()

  override fun definition() = ModuleDefinition {
    Name("DictionaryModule")

    Events("onProgress")

    AsyncFunction("getPacks") {
      packs()
    }

    AsyncFunction("remoteInfo") { url: String ->
      val connection = open(url, "HEAD")
      try {
        val code = connection.responseCode
        if (code != HttpURLConnection.HTTP_OK) throw Exception("HTTP $code")
        mapOf("bytes" to connection.contentLengthLong, "modified" to (connection.getHeaderField("Last-Modified") ?: ""))
      } finally {
        connection.disconnect()
      }
    }

    AsyncFunction("install") { language: String, url: String ->
      val slug = slugOf(language)
      if (!installing.add(slug)) throw Exception("$language is already being downloaded")
      cancelled.remove(slug)
      try {
        install(language, slug, url)
      } finally {
        installing.remove(slug)
        cancelled.remove(slug)
      }
    }

    Function("cancel") { language: String ->
      cancelled.add(slugOf(language))
    }

    AsyncFunction("remove") { language: String ->
      val slug = slugOf(language)
      cancelled.add(slug)
      loaded.remove(slug)
      File(dir, "$slug.dict").delete()
      File(dir, "$slug.meta").delete()
      File(dir, "$slug.jsonl.part").delete()
    }

    AsyncFunction("search") { language: String, query: String, limit: Int ->
      search(entries(language), query, limit)
    }

    AsyncFunction("pick") { language: String, seed: Int, allowExplicit: Boolean ->
      pick(entries(language), seed, allowExplicit)
    }
  }

  // ------------------------------------------------------------------ packs on disk

  private fun slugOf(language: String) = language.trim().lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-')

  private fun packs(): List<Map<String, Any>> =
    (dir.listFiles { f -> f.name.endsWith(".meta") } ?: emptyArray()).mapNotNull { file ->
      try {
        val meta = JSONObject(file.readText())
        val pack = File(dir, file.name.removeSuffix(".meta") + ".dict")
        if (!pack.exists() || meta.optInt("v", 0) != PACK_VERSION) return@mapNotNull null
        mapOf(
          "language" to meta.getString("language"),
          "words" to meta.optInt("words", 0),
          "bytes" to pack.length(),
          "builtAt" to meta.optLong("builtAt", 0L),
          "sourceModified" to meta.optString("sourceModified", ""),
          "sourceBytes" to meta.optLong("sourceBytes", 0L),
        )
      } catch (e: Exception) {
        null
      }
    }.sortedBy { it["language"] as String }

  private fun open(url: String, method: String = "GET"): HttpURLConnection =
    (URL(url).openConnection() as HttpURLConnection).apply {
      requestMethod = method
      connectTimeout = 20_000
      readTimeout = 60_000
      instanceFollowRedirects = true
      setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36")
    }

  private fun progress(language: String, phase: String, done: Long, total: Long) {
    sendEvent("onProgress", mapOf("language" to language, "phase" to phase, "done" to done, "total" to total))
  }

  // ------------------------------------------------------------------ install: download, then build

  private fun install(language: String, slug: String, url: String): Map<String, Any> {
    val raw = File(dir, "$slug.jsonl.part")
    val built = File(dir, "$slug.dict.part")
    try {
      val connection = open(url)
      var modified = ""
      var total = -1L
      try {
        val code = connection.responseCode
        if (code != HttpURLConnection.HTTP_OK) throw Exception(if (code == 404) "No dictionary for $language on kaikki.org" else "HTTP $code")
        modified = connection.getHeaderField("Last-Modified") ?: ""
        total = connection.contentLengthLong
        var last = 0L
        var done = 0L
        connection.inputStream.use { input ->
          raw.outputStream().use { output ->
            val buffer = ByteArray(128 * 1024)
            while (true) {
              if (cancelled.contains(slug)) throw Cancelled()
              val n = input.read(buffer)
              if (n < 0) break
              output.write(buffer, 0, n)
              done += n
              val now = System.currentTimeMillis()
              if (now - last >= PROGRESS_GAP_MS) {
                last = now
                progress(language, "download", done, total)
              }
            }
          }
        }
        progress(language, "download", done, if (total > 0) total else done)
        if (total <= 0) total = done
      } finally {
        connection.disconnect()
      }

      val words = build(language, slug, raw, built, raw.length())
      if (words == 0) throw Exception("No words found in the $language dictionary")
      val pack = File(dir, "$slug.dict")
      if (!built.renameTo(pack)) {
        built.copyTo(pack, overwrite = true)
        built.delete()
      }
      val meta = JSONObject()
        .put("v", PACK_VERSION)
        .put("language", language)
        .put("words", words)
        .put("builtAt", System.currentTimeMillis())
        .put("sourceModified", modified)
        .put("sourceBytes", total)
      File(dir, "$slug.meta").writeText(meta.toString())
      loaded.remove(slug)
      return mapOf(
        "language" to language,
        "words" to words,
        "bytes" to pack.length(),
        "builtAt" to meta.getLong("builtAt"),
        "sourceModified" to modified,
        "sourceBytes" to total,
      )
    } catch (e: Cancelled) {
      throw Exception("Cancelled")
    } finally {
      raw.delete()
      built.delete()
    }
  }

  /** Reads kaikki's JSON lines (one entry each) and writes the compact pack. Returns the entries kept. */
  private fun build(language: String, slug: String, raw: File, out: File, total: Long): Int {
    var read = 0L
    var last = 0L
    var kept = 0
    val counting = object : FilterInputStream(raw.inputStream()) {
      override fun read(): Int = super.read().also { if (it >= 0) read++ }
      override fun read(b: ByteArray, off: Int, len: Int): Int = super.read(b, off, len).also { if (it > 0) read += it }
    }
    BufferedReader(InputStreamReader(counting as InputStream, Charsets.UTF_8), 256 * 1024).use { reader ->
      out.bufferedWriter(Charsets.UTF_8).use { writer ->
        while (true) {
          if (cancelled.contains(slug)) throw Cancelled()
          val line = reader.readLine() ?: break
          if (line.isEmpty()) continue
          val now = System.currentTimeMillis()
          if (now - last >= PROGRESS_GAP_MS) {
            last = now
            progress(language, "build", read, total)
          }
          val entry = try {
            compact(JSONObject(line))
          } catch (e: Exception) {
            null
          } ?: continue
          writer.write(entry)
          writer.write("\n")
          kept++
        }
      }
    }
    progress(language, "build", total, total)
    return kept
  }

  /** One kaikki entry as a pack line: word, part of speech, romanisation, IPA, then its English senses. Null when there's nothing to learn from it. */
  private fun compact(entry: JSONObject): String? {
    val word = entry.optString("word").trim()
    val pos = entry.optString("pos")
    if (word.isEmpty() || pos in SKIP_POS) return null
    val senses = ArrayList<String>()
    val list = entry.optJSONArray("senses") ?: return null
    for (i in 0 until list.length()) {
      if (senses.size >= MAX_SENSES) break
      val sense = list.optJSONObject(i) ?: continue
      // "plural of ...", "alternative spelling of ...": not meanings.
      if (sense.has("form_of") || sense.has("alt_of")) continue
      val glosses = sense.optJSONArray("glosses") ?: continue
      val parts = (0 until glosses.length()).map { glosses.optString(it).trim() }.filter { it.isNotEmpty() }
      if (parts.isEmpty()) continue
      var gloss = parts.joinToString(": ")
      // Its context ("informal", "of a person") leads in brackets.
      val tags = ArrayList<String>()
      sense.optJSONArray("tags")?.let { a -> for (t in 0 until a.length()) tags.add(a.optString(t)) }
      sense.optJSONArray("raw_tags")?.let { a -> for (t in 0 until a.length()) tags.add(a.optString(t)) }
      if (tags.any { it == "form-of" || it == "alt-of" }) continue
      if (tags.isNotEmpty()) gloss = "(${tags.distinct().sortedByDescending { it in EXPLICIT_TAGS }.take(3).joinToString(", ")}) $gloss"
      if (gloss.length > MAX_GLOSS) gloss = gloss.substring(0, MAX_GLOSS - 1) + "…"
      senses.add(clean(gloss))
    }
    if (senses.isEmpty()) return null
    var roman = ""
    entry.optJSONArray("forms")?.let { forms ->
      for (i in 0 until forms.length()) {
        val form = forms.optJSONObject(i) ?: continue
        val tags = form.optJSONArray("tags") ?: continue
        if ((0 until tags.length()).any { tags.optString(it) == "romanization" }) {
          roman = form.optString("form")
          break
        }
      }
    }
    var ipa = ""
    entry.optJSONArray("sounds")?.let { sounds ->
      for (i in 0 until sounds.length()) {
        val value = sounds.optJSONObject(i)?.optString("ipa").orEmpty()
        if (value.isNotEmpty()) {
          ipa = value
          break
        }
      }
    }
    return listOf(clean(word), pos, clean(roman), clean(ipa), senses.joinToString(SENSE.toString())).joinToString(FIELD.toString())
  }

  private fun clean(text: String) = text.replace(FIELD, ' ').replace(SENSE, ' ').replace('\n', ' ').trim()

  // ------------------------------------------------------------------ search

  private fun normalise(text: String): String =
    Normalizer.normalize(text.lowercase(), Normalizer.Form.NFD).replace(MARKS, "").trim()

  private fun entries(language: String): List<Entry> {
    val slug = slugOf(language)
    loaded[slug]?.let { return it }
    synchronized(loaded) {
      loaded[slug]?.let { return it }
      val file = File(dir, "$slug.dict")
      if (!file.exists()) throw Exception("$language isn't downloaded")
      val list = ArrayList<Entry>()
      file.bufferedReader(Charsets.UTF_8).useLines { lines ->
        for (line in lines) {
          val f = line.split(FIELD)
          if (f.size < 5) continue
          list.add(Entry(f[0], normalise(f[0]), f[1], f[2], normalise(f[2]), f[3], f[4].split(SENSE)))
        }
      }
      loaded[slug] = list
      return list
    }
  }

  /** The words matching, best first: by the word or its romanisation, else by English meaning. */
  private fun search(all: List<Entry>, query: String, limit: Int): List<Map<String, Any>> {
    val q = normalise(query)
    if (q.isEmpty()) return emptyList()
    val whole = Regex("(^|[^\\p{L}\\p{N}])${Regex.escape(q)}($|[^\\p{L}\\p{N}])")
    class Scored(val entry: Entry, val score: Int, val matched: String, val sense: Int)
    val found = ArrayList<Scored>()
    for (entry in all) {
      var best = 0
      var bestSense = 0
      var matched = "meaning"
      if (entry.wordNorm == q || entry.romanNorm == q) {
        best = 1000
        matched = "word"
      } else if (entry.wordNorm.startsWith(q) || (entry.romanNorm.isNotEmpty() && entry.romanNorm.startsWith(q))) {
        best = 300 - minOf(entry.word.length, 100)
        matched = "word"
      }
      // English meanings: the meaning is the word ("hot"), one of a list ("hot, warm"), starts with it, or mentions it.
      for ((i, sense) in entry.senses.withIndex()) {
        val text = normalise(sense.replace(LEADING_CONTEXT, "").removePrefix("to "))
        val score = when {
          text == q -> 600
          text.split(LIST_SPLIT).any { it.trim().removePrefix("to ") == q } -> 520
          text.startsWith("$q ") || text.startsWith("$q,") || text.startsWith("$q;") -> 350
          whole.containsMatchIn(text) -> 150
          else -> 0
        }
        if (score > 0) {
          val adjusted = score - minOf(text.length / 8, 40) - i * 3
          if (adjusted > best) {
            best = adjusted
            bestSense = i
            matched = "meaning"
          }
        }
      }
      if (best > 0) found.add(Scored(entry, best, matched, bestSense))
    }
    found.sortByDescending { it.score }
    return found.take(limit).map { hit(it.entry, it.sense, it.matched) }
  }

  private fun hit(entry: Entry, sense: Int, matched: String): Map<String, Any> = mapOf(
    "word" to entry.word,
    "pos" to entry.pos,
    "roman" to entry.roman,
    "ipa" to entry.ipa,
    "gloss" to entry.senses[sense],
    "matched" to matched,
    "more" to entry.senses.filterIndexed { i, _ -> i != sense }.take(4),
  )

  /** Whether a sense is marked vulgar, offensive and the like (its context leads the gloss in brackets). */
  private fun explicit(sense: String): Boolean {
    if (!sense.startsWith("(")) return false
    val context = sense.substring(1, sense.indexOf(')').let { if (it < 0) sense.length else it }).lowercase()
    return context.split(LIST_SPLIT).any { it.trim() in EXPLICIT_TAGS }
  }

  /** A word to learn: the same one for the same seed. Skips tiny glosses and long ones, things that aren't plain words, and (unless allowed) explicit ones. */
  private fun pick(all: List<Entry>, seed: Int, allowExplicit: Boolean): Map<String, Any>? {
    if (all.isEmpty()) return null
    val start = Math.floorMod(seed.toLong() * 2654435761L, all.size.toLong()).toInt()
    for (step in 0 until minOf(all.size, 400)) {
      val entry = all[(start + step) % all.size]
      if (entry.pos in setOf("noun", "verb", "adj", "adv") && entry.word.length in 3..14 && !entry.word.contains(' ') && entry.senses[0].length in 3..90 &&
        (allowExplicit || !explicit(entry.senses[0]))
      ) {
        return hit(entry, 0, "word")
      }
    }
    // Nothing suitable in reach: fall back to any entry that isn't explicit (or any at all when allowed).
    val fallback = all.firstOrNull { allowExplicit || !explicit(it.senses[0]) } ?: return null
    return hit(fallback, 0, "word")
  }
}
