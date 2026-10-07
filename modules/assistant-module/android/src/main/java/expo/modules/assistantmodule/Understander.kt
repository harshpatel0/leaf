package expo.modules.assistantmodule

import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** Something the app can name: a card, a to-do list, a station. `names` are the ways it may be called. */
class Entity(val kind: String, val id: String, val names: List<String>)

/** A stretch of the question that names an [Entity] (token positions `from` until `to`). */
class Match(val kind: String, val id: String, val name: String, val score: Double, val from: Int, val to: Int)

/** What the question is: one of a fixed list of intents (or [Understander.UNKNOWN]) and the things it named. */
class Understanding(
  val intent: String,
  val confidence: Double,
  val matches: List<Match>,
  /** Who decided: the plain word-matching ("rules") or the optional embedding model. */
  val via: String = "rules",
  /** Other intents the embedding model thought likely (intent to probability), best first - a question several cards could answer. */
  val alternatives: List<Pair<String, Double>> = emptyList(),
)

/**
 * Leaf Assistant's understanding of a typed question. Not a language model and nothing generative: it picks
 * ONE intent from a fixed list by comparing the question with example phrasings (word, word-pair and
 * letter-triple counts, so a typo or a different word order still lands), and finds which of the app's own
 * names (cards, lists, stations...) the question mentions. It returns only the intent and the names found -
 * the app then answers from its cards with fixed templates. Anything it doesn't recognise is [UNKNOWN].
 *
 * It does no networking and reads nothing but the question and the names it is handed.
 */
object Understander {
  const val UNKNOWN = "unknown"

  /** The optional embedding model (Settings → Leaf Assistant); null until it's switched on and loaded. */
  @Volatile
  var embedding: EmbeddingModel? = null

  /** The model's answer counts at this probability - and for the actions that change a list (ticking, removing...) at a higher one. */
  private const val EMBED_MIN = 0.5
  private const val EMBED_MIN_ACTION = 0.6
  /** Intents only the embedding model knows that DO something (tick a task, set a timer, change a setting...): it takes over for these when it's sure. */
  private val TASK_ACTIONS = setOf(
    "task_done", "task_undone", "task_remove", "task_add", "task_clear",
    "reminder_add", "timer_set", "timer_op", "stopwatch_op", "note_add", "theme_set", "setting_set", "cards_fold", "card_pin", "go_page",
    "list_add", "card_power", "media_control", "popcorn_op",
    // Specific enough that the model overrides the word-matching ("how do you say thank you in Swahili" is not "thanks").
    "topic_dictionary", "calculate", "topic_excuse", "date_now",
  )
  /** Another intent is worth showing beside the best one when it's at least this likely. */
  private const val ALT_MIN = 0.2
  private const val PLACEHOLDER = "ent"

  /** Below this, a question isn't understood. */
  private const val MIN_CONFIDENCE = 0.55
  /** The best intent must lead the next one by this much. */
  private const val MIN_MARGIN = 0.04
  /** A name must be this alike (1 = identical) to count as mentioned. */
  private const val MIN_NAME_MATCH = 0.84
  /** Questions that name something ("open it", "what is it") score a little lower than the ones about a topic, so a topic wins a tie. */
  private const val GENERIC_DISCOUNT = 0.9
  private val GENERIC = setOf("open_card", "ask_card", "read_list")

  /** Every intent, with phrasings of it. `ent` stands for "a name the app knows". */
  private val EXAMPLES: Map<String, List<String>> = mapOf(
    "next_departure" to listOf(
      "when is my next train", "when is the next train", "when is my next bus", "when is the next bus",
      "next train", "next bus", "my next train", "my next bus", "when does my train leave", "when does my bus leave",
      "when does the next train leave", "when does the next bus leave",
      "when is the next train to ent", "when is my next train to ent", "next train to ent", "next bus to ent",
      "when is the next bus to ent", "when is the ent train", "when is the ent bus", "when does the ent train leave",
      "when does the ent bus leave", "ent train", "ent bus", "ent trains", "ent buses", "ent train times", "ent bus times",
      "when do i leave for ent", "when do i need to leave for ent", "what time do i leave for ent", "when should i leave for ent train",
      "how long until my train", "how long until the next bus", "how long until the next train", "how many minutes until my train",
      "how many minutes until the next bus", "what time is my next train", "what time is the next bus", "what time is the next train",
      "when is the train from ent", "when does ent leave", "what is leaving from ent", "what leaves from ent",
      "any trains soon", "any buses soon", "any train soon", "is my train on time", "is the train late", "is my bus late",
      "is the next train late", "how is the train", "train times", "bus times", "when is my train", "when is my bus",
      "when does the train leave", "when does the bus leave", "when is the train", "when is the bus", "when do i need to leave",
      "when is the next train leaving ent", "when is the next bus leaving ent", "next train from ent", "next bus from ent",
      "when is my train to ent", "when is my bus to ent", "when is my ent train", "when is my ent bus",
    ),
    "open_card" to listOf(
      "open ent", "show me ent", "show ent", "go to ent", "take me to ent", "jump to ent", "pull up ent", "bring up ent",
      "open my ent", "open up ent", "switch to ent", "show me my ent", "launch ent", "open the ent", "show the ent",
      "go to my ent", "go to the ent", "take me to my ent", "show my ent", "open ent card", "show ent card",
    ),
    "ask_card" to listOf(
      "what is ent", "how is ent", "what is on ent", "what is happening with ent", "about ent", "status of ent", "any update on ent",
      "check ent", "what about ent", "what is my ent", "how is my ent", "update on ent", "what does ent say", "how are my ent",
      "what are my ent", "how are the ent", "what is the ent", "what is the latest on ent", "any news on ent", "how is the ent",
      "ent update", "ent status", "ent now", "what is new with ent", "what is going on with ent",
    ),
    "read_list" to listOf(
      "what is on my ent", "what is in my ent", "read my ent", "read me my ent", "what is on the ent", "what do i need on ent",
      "what is left on ent", "what is on my ent list", "what is in the ent list", "read ent list", "list ent", "read ent",
      "what is on my list", "what is on my to do list", "what is on my to do", "what do i need to do", "what is left to do",
      "what are my tasks", "what tasks do i have", "what do i have to do", "what do i have to do today", "my tasks", "my to do list",
      "read my to do list", "read my list", "what is on the list", "what is left on my list", "what do i need to buy",
      "what do i need to get", "what is on my shopping list", "what is left on my to do list", "what is on my ent list today",
      "what is still to do", "what is still on my list", "how many tasks do i have", "how many things are left", "what is on ent list",
    ),
    "weather" to listOf(
      "what is the weather", "how is the weather", "what is the weather like", "weather", "weather today", "weather in ent",
      "what is the weather in ent", "will it rain", "is it going to rain", "is it raining", "do i need an umbrella", "how hot is it",
      "how cold is it", "what is the temperature", "how warm is it", "is it sunny", "what is the forecast", "forecast",
      "will it rain today", "will it rain tomorrow", "is it hot", "is it cold", "is it hot outside", "is it cold outside",
      "what is it like outside", "how is it outside", "what is the weather going to be", "weather forecast", "temperature",
      "how hot is it in ent", "will it rain in ent", "is it going to rain in ent", "what is the temperature in ent",
    ),
    "traffic" to listOf(
      "how is the traffic", "what is the traffic like", "traffic", "how long to drive to ent", "how long will it take to drive",
      "how is my drive", "how long is my drive", "is there traffic", "how long to get to ent", "drive time", "how bad is the traffic",
      "traffic to ent", "how is traffic", "is the traffic bad", "any traffic", "traffic now", "how long is the drive to ent",
      "how long does it take to drive to ent", "when should i leave for the airport", "how is the traffic to ent",
    ),
    "time_now" to listOf(
      "what time is it", "what is the time", "time", "what time is it in ent", "time in ent", "what is the time in ent",
      "current time", "what time is it now", "what is the time now", "what time is it there in ent", "tell the time",
    ),
    "media" to listOf(
      "what is playing", "what song is this", "what is this song", "what music is playing", "now playing", "who sings this",
      "what am i listening to", "what is this", "what song is playing", "what is playing now", "what is on the radio",
    ),
    "help" to listOf(
      "help", "what can you do", "what can i ask", "what can i ask you", "how do you work", "what are you", "who are you",
      "what can you help with", "what do you do", "how does this work", "what can i say", "show me what you can do",
    ),
    "greet" to listOf(
      "hi", "hello", "hey", "hey leaf", "hi leaf", "hello leaf", "good morning", "good afternoon", "good evening", "yo", "hiya",
      "hi there", "hello there", "morning", "evening",
    ),
    "thanks" to listOf(
      "thanks", "thank you", "cheers", "thanks leaf", "ta", "great thanks", "nice one", "thank you leaf", "thanks a lot",
      "many thanks", "ta very much", "legend", "perfect thanks", "awesome thanks",
    ),
  )

  /** Words that carry no meaning to be matched on; they never make a name on their own. */
  private val STOP = setOf(
    "a", "an", "the", "my", "me", "i", "is", "are", "of", "on", "in", "at", "to", "for", "it", "do", "does", "what", "how", "when", "show",
    "open", "go", "and", "or", "this", "that", "from", "with", "about", "any", "be", "am", "was", "can", "will", "you", "your", "there",
  )

  /** Words dropped from a name when it is matched by one of its words alone. */
  private val GENERIC_NAME_WORDS = setOf("list", "card", "stn", "station", "stop", "the", "my", "to", "from", "of", "and", "page", "lists")

  /** Spoken padding that says nothing ("can you", "please"). */
  private val PADDING = listOf(
    "can you please ", "could you please ", "would you please ", "can you ", "could you ", "would you ", "i would like to know ",
    "i want to know ", "i need to know ", "do you know ", "tell me ", "give me ", "let me know ", "i was wondering ", "i wonder ",
  )
  private val FILLER = setOf("please", "pls", "kindly", "actually", "just", "leaf", "assistant", "um", "uh", "so", "okay", "ok")

  /** Different words for the same thing, so each phrasing needn't be listed. */
  private val SYNONYMS = mapOf(
    "leaving" to "leave", "leaves" to "leave", "departing" to "leave", "departs" to "leave", "depart" to "leave", "departure" to "leave",
    "departures" to "leave", "rainy" to "rain", "raining" to "rain", "rains" to "rain", "temp" to "temperature", "temps" to "temperature",
    "tune" to "song", "track" to "song", "music" to "song", "songs" to "song", "tasks" to "task", "todos" to "to do", "todo" to "to do",
    "minutes" to "minute", "mins" to "minute", "min" to "minute", "tram" to "train", "ferry" to "train", "metro" to "train",
    "driving" to "drive", "drives" to "drive", "hey" to "hey", "wheres" to "where is", "whos" to "who is", "gonna" to "going to",
    "umbrellas" to "umbrella", "sunny" to "sun", "hotter" to "hot", "colder" to "cold", "warmer" to "warm", "outside" to "outside",
    "lists" to "list", "shopping" to "shopping", "groceries" to "shopping", "grocery" to "shopping",
  )

  // --------------------------------------------------------------------------------------------- text

  /** The question as plain lower-case words: contractions opened up, padding and punctuation gone. */
  fun words(raw: String): List<String> {
    var s = " " + raw.lowercase().replace('’', '\'').replace('‘', '\'').replace('`', '\'') + " "
    for ((from, to) in CONTRACTIONS) s = s.replace(from, to)
    s = s.replace(Regex("(\\p{L})'s\\b"), "$1").replace("'", "")
    s = s.replace(Regex("[^\\p{L}\\p{N}]+"), " ")
    s = " " + s.trim() + " "
    for (pad in PADDING) s = s.replace(" $pad", " ")
    val out = ArrayList<String>()
    for (w in s.trim().split(' ')) {
      if (w.isEmpty()) continue
      val mapped = SYNONYMS[w] ?: w
      for (part in mapped.split(' ')) out.add(part)
    }
    val kept = out.filter { it !in FILLER }
    return if (kept.isEmpty()) out else kept
  }

  private val CONTRACTIONS = listOf(
    "what's" to "what is", "whats" to "what is", "when's" to "when is", "whens" to "when is", "how's" to "how is", "hows" to "how is",
    "where's" to "where is", "who's" to "who is", "it's" to "it is", "i'm" to "i am", "i'd" to "i would", "i've" to "i have",
    "that's" to "that is", "there's" to "there is", "what're" to "what are", "don't" to "do not", "doesn't" to "does not",
    "isn't" to "is not", "aren't" to "are not", "won't" to "will not", "can't" to "can not", "wanna" to "want to", "gimme" to "give me",
  )

  /** A word with its plural taken off ("lists" → "list", "buses" → "bus"). */
  fun stem(w: String): String = when {
    w.length <= 3 -> w
    w.endsWith("ies") -> w.dropLast(3) + "y"
    w.endsWith("sses") -> w.dropLast(2)
    w.endsWith("ses") && w.length > 4 -> w.dropLast(2)
    w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is") -> w.dropLast(1)
    else -> w
  }

  private fun stems(words: List<String>) = words.map(::stem)

  // --------------------------------------------------------------------------------------------- the "embedding"

  private class Example(val intent: String, val vector: Map<String, Double>, val norm: Double)

  private val IDF: Map<String, Double>
  private val MAX_IDF: Double
  private val CORPUS: List<Example>

  init {
    val phrases = EXAMPLES.flatMap { (intent, list) -> list.map { intent to stems(words(it)) } }
    val df = HashMap<String, Int>()
    for ((_, stemmed) in phrases) for (key in features(stemmed).keys) df[key] = (df[key] ?: 0) + 1
    val n = phrases.size.toDouble()
    IDF = df.mapValues { (_, count) -> ln((n + 1.0) / (count + 1.0)) + 1.0 }
    MAX_IDF = IDF.values.maxOrNull() ?: 1.0
    CORPUS = phrases.map { (intent, stemmed) ->
      val vector = weigh(features(stemmed))
      Example(intent, vector, norm(vector.values))
    }
  }

  /** Features of a phrase with how much each counts: words, word pairs and letter triples (which forgive typos). */
  private fun features(stemmed: List<String>): Map<String, Double> {
    val out = HashMap<String, Double>()
    fun put(key: String, weight: Double) {
      if ((out[key] ?: 0.0) < weight) out[key] = weight
    }
    for (s in stemmed) {
      put("w:$s", if (s == PLACEHOLDER) 1.2 else 1.0)
      if (s.length >= 4 && s != PLACEHOLDER) {
        val padded = "#$s#"
        for (i in 0..padded.length - 3) put("c:${padded.substring(i, i + 3)}", 0.3)
      }
    }
    for (i in 0 until stemmed.size - 1) put("b:${stemmed[i]}_${stemmed[i + 1]}", 0.8)
    return out
  }

  private fun weigh(features: Map<String, Double>): Map<String, Double> {
    val out = HashMap<String, Double>()
    for ((key, w) in features) {
      val idf = IDF[key] ?: continue
      out[key] = w * idf
    }
    return out
  }

  private fun norm(values: Collection<Double>) = sqrt(values.sumOf { it * it })

  /** How alike the question is to each intent's phrasings (0 to 1), the best phrasing of each. */
  private fun scores(stemmed: List<String>): Map<String, Double> {
    val features = features(stemmed)
    val vector = weigh(features)
    // A word nobody has ever used in an example weighs the question down: it is probably about something else.
    var unknown = 0.0
    for ((key, w) in features) if (key.startsWith("w:") && key !in IDF) unknown += (w * MAX_IDF) * (w * MAX_IDF)
    val qNorm = sqrt(vector.values.sumOf { it * it } + unknown)
    val best = HashMap<String, Double>()
    if (qNorm == 0.0) return best
    for (example in CORPUS) {
      var dot = 0.0
      for ((key, w) in vector) dot += w * (example.vector[key] ?: 0.0)
      val cosine = dot / (qNorm * example.norm)
      if (cosine > (best[example.intent] ?: 0.0)) best[example.intent] = cosine
    }
    return best
  }

  // --------------------------------------------------------------------------------------------- names

  /** 1 for the same word, down to 0; words under five letters must be identical (so "work" is never "walk"). */
  private fun alike(a: String, b: String): Double {
    if (a == b) return 1.0
    if (a.length < 5 || b.length < 5) return 0.0
    val longest = max(a.length, b.length)
    if (kotlin.math.abs(a.length - b.length) > 2) return 0.0
    return 1.0 - editDistance(a, b).toDouble() / longest
  }

  /** Letters to change, add or drop to turn one word into the other; a swap of neighbours counts once. */
  private fun editDistance(a: String, b: String): Int {
    val d = Array(a.length + 1) { IntArray(b.length + 1) }
    for (i in 0..a.length) d[i][0] = i
    for (j in 0..b.length) d[0][j] = j
    for (i in 1..a.length) for (j in 1..b.length) {
      val cost = if (a[i - 1] == b[j - 1]) 0 else 1
      d[i][j] = min(min(d[i - 1][j] + 1, d[i][j - 1] + 1), d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1]) d[i][j] = min(d[i][j], d[i - 2][j - 2] + 1)
    }
    return d[a.length][b.length]
  }

  /** Which of the entities the question names, best first. */
  fun findMatches(questionStems: List<String>, entities: List<Entity>): List<Match> {
    val found = ArrayList<Match>()
    for (entity in entities) {
      var best: Match? = null
      for (name in entity.names) {
        val nameStems = stems(words(name))
        if (nameStems.isEmpty()) continue
        val joined = nameStems.joinToString(" ")
        // The whole name, as written (or a word longer or shorter - "Cottesloe" for "Cottesloe Stn").
        for (len in max(1, nameStems.size - 1)..min(4, nameStems.size + 1)) {
          if (len > questionStems.size) break
          for (from in 0..questionStems.size - len) {
            val span = questionStems.subList(from, from + len)
            if (span.all { it in STOP }) continue
            val score = alike(span.joinToString(" "), joined) * (if (len == nameStems.size) 1.0 else 0.95)
            if (score >= MIN_NAME_MATCH && (best == null || score > best.score)) best = Match(entity.kind, entity.id, name, score, from, from + len)
          }
        }
        // One distinctive word of a longer name ("shopping" for "Shopping list").
        if (nameStems.size > 1) {
          for (word in nameStems) {
            if (word in GENERIC_NAME_WORDS || word in STOP || word.length < 4) continue
            for (i in questionStems.indices) {
              val score = alike(questionStems[i], word) * 0.9
              if (score >= MIN_NAME_MATCH * 0.9 && (best == null || score > best.score)) best = Match(entity.kind, entity.id, name, score, i, i + 1)
            }
          }
        }
      }
      if (best != null) found.add(best)
    }
    return found.sortedByDescending { it.score }
  }

  /** The question with each name it mentions replaced by `ent`. */
  private fun masked(questionStems: List<String>, matches: List<Match>): List<String> {
    if (matches.isEmpty()) return questionStems
    val covered = BooleanArray(questionStems.size)
    for (m in matches) for (i in m.from until m.to) covered[i] = true
    val out = ArrayList<String>()
    for (i in questionStems.indices) {
      if (!covered[i]) out.add(questionStems[i])
      else if (out.lastOrNull() != PLACEHOLDER) out.add(PLACEHOLDER)
    }
    return out
  }

  // --------------------------------------------------------------------------------------------- the whole thing

  fun understand(question: String, entities: List<Entity>): Understanding {
    val stemmed = stems(words(question))
    if (stemmed.isEmpty() || stemmed.size > 24) return Understanding(UNKNOWN, 0.0, emptyList())
    val matches = findMatches(stemmed, entities)
    val plain = scores(stemmed)
    val named = if (matches.isEmpty()) plain else scores(masked(stemmed, matches))

    val combined = HashMap<String, Double>()
    for (intent in EXAMPLES.keys) {
      val raw = max(plain[intent] ?: 0.0, named[intent] ?: 0.0)
      combined[intent] = if (intent in GENERIC) raw * GENERIC_DISCOUNT else raw
    }
    val ranked = combined.entries.sortedByDescending { it.value }
    val top = ranked[0]
    val second = ranked.getOrNull(1)?.value ?: 0.0
    var intent = top.key
    val confidence = top.value
    val runnerUp = ranked.getOrNull(1)?.key
    if (confidence < MIN_CONFIDENCE) {
      intent = UNKNOWN
    } else if (confidence - second < MIN_MARGIN) {
      // "What are my tasks" fits asking about a card and reading a list equally: the name decides. Otherwise it's unclear.
      val pair = setOf(top.key, runnerUp)
      intent = if (pair == setOf("ask_card", "read_list")) (if (matches.any { it.kind == "list" || it.kind == "note" }) "read_list" else "ask_card") else UNKNOWN
    }

    // A name on its own ("stocks", "shopping list") is a question about it.
    if (intent == UNKNOWN && matches.isNotEmpty()) {
      val covered = BooleanArray(stemmed.size)
      for (m in matches) for (i in m.from until m.to) covered[i] = true
      if (stemmed.indices.all { covered[it] || stemmed[it] in STOP }) intent = if (matches.any { it.kind == "list" || it.kind == "note" }) "read_list" else "ask_card"
    }

    // Naming something is what those intents are for: without a name there's nothing to open or ask about.
    if ((intent == "open_card" || intent == "ask_card") && matches.isEmpty()) intent = UNKNOWN
    return withEmbedding(question, Understanding(intent, confidence, matches))
  }

  /**
   * The embedding model, when it's on: it takes over for the task actions when it's sure, and fills in when the word-matching
   * found nothing. Where the word-matching has an answer for anything else, that stands.
   */
  private fun withEmbedding(question: String, rules: Understanding): Understanding {
    val model = embedding ?: return rules
    val ranked = model.classifyTop(question, 4)
    val guess = ranked.firstOrNull() ?: return rules
    // The runners-up (never "unknown"): other cards that could answer too.
    val alternatives = ranked.drop(1).filter { it.intent != UNKNOWN && it.probability >= ALT_MIN }.map { it.intent to it.probability }
    if (guess.intent == UNKNOWN) return rules
    if (guess.intent in TASK_ACTIONS) {
      return if (guess.probability >= EMBED_MIN_ACTION) Understanding(guess.intent, guess.probability, rules.matches, "embedding", alternatives) else rules
    }
    if (rules.intent != UNKNOWN || guess.probability < EMBED_MIN) return Understanding(rules.intent, rules.confidence, rules.matches, rules.via, alternatives)
    // Naming something is what those intents are for: without a name there's nothing to open or ask about.
    if ((guess.intent == "open_card" || guess.intent == "ask_card") && rules.matches.isEmpty()) return rules
    return Understanding(guess.intent, guess.probability, rules.matches, "embedding", alternatives)
  }
}
