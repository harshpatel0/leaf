/** The same card as everything.ts, with the Kotlin kit; and a stand-in for Leaf that asks it what comes in, a line at a time. */
import android.content.Context
import android.os.Bundle
import com.harshpatel.leafcards.*
import java.util.Base64

private const val NASTY = "<&\"> \u0001\n\uD83Dé😀"

class Everything : LeafCardProvider() {
  private var count = 0
  private var crashed = false

  override fun cards() = listOf(
    LeafCard(
      "all", title = "All", icon = "zap", about = "Everything", half = true, glance = true,
      phrases = listOf(Phrase("hi", "Hi", "say hi to {name}", confirm = "Sure?")),
      settings = listOf(
        Setting.section("Section"),
        Setting.many("many", "Many", mapOf("a" to "A", "b" to "B"), listOf("b")),
        Setting.list("list", "List", search = true, max = 3),
        Setting.time("time", "Time", "07:30", on = "many=b"),
        Setting.date("date", "Date"),
        Setting.number("number", "Number", 8, min = 1, max = 20, unit = "cm"),
        Setting.choice("choice", "Choice", mapOf("x" to "X", "y" to "Y"), "y"),
        Setting.text("text", "Text", "hi", placeholder = "Type"),
        Setting.switch("switch", "Switch", true, help = "On or off"),
        Setting.button("Reset", "reset", button = "Do it", confirm = "Sure?", danger = true),
        Setting.note("Note"),
      ),
    ),
  )

  override fun draw(kind: String, ask: Ask): Element {
    if (ask.action == "crash" && !crashed) {
      crashed = true
      error("On purpose")
    }
    if (ask.action == "add") count += 1
    if (ask.action == "reset") return card(save = mapOf("many" to emptyList<Element>(), "list" to listOf(option("z", "Zed")), "time" to "08:00")) { text("reset") }
    return cardWithViews(summary = "$count", state = "$count", refreshAfter = 60, pages = mapOf("story/1" to page(title = "One") { text("1") })) {
      pinned { text("pin"); progress(0.5) }
      half { text("half") }
      fullscreen { text("full") }
      collapsed { text("${ask.action ?: "none"} ${ask.list("many").joinToString("+")}") }
      expanded {
        text(NASTY, style = Style.Big, tone = Tone.Warning, bold = true)
        icon("smile", size = Size.Small)
        badge("b", tone = Tone.Good)
        row(gap = Gap.None, scroll = true, size = Size.Large) { text("x"); text("y") }
        column { divider() }
        grid { stat("l", 1, change = "+1", icon = "zap"); ring(0.5, "50%") }
        box(tone = Tone.Bad, open = "story/1", fullscreen = true) { text("t") }
        chart(listOf(1, 2.5), listOf("a,b", "c"), bars = true, min = 0)
        time(1_798_182_000_000, show = Show.Clock)
        image("/a.png", "a", srcDark = "/b.png", caption = "c")
        list("feed", more = 1, stories = true) { item("i", checked = true, progress = 0.25, action = "z") }
        list { item("plain") }
        button("Add", "add", kind = ButtonKind.Main)
        does("Copy", copy = "words", icon = "copy")
        switch("s", "f", true)
        choice("c", mapOf("x" to "X"), "x", scroll = true)
        slider("s", "v", 3, max = 9)
        stepper("s", "w", 3)
        input("id", keyboard = Keyboard.Email, lines = 3, paste = true)
        link("w", "https://a.b/")
      }
    }
  }

  override fun choicesFor(kind: String, key: String, typed: String, ask: Ask) =
    found(listOf(option("$typed${ask.list("many").size}", "Found $typed", detail = "d", icon = "star")), "None")

  override fun drawPage(kind: String, name: String, id: String, ask: Ask) = when {
    name != "story" || id == "gone" -> null
    ask.action == "delete" -> page(go = "back", message = "Deleted") {}
    else -> page(title = "Story $id") {
      text(words("a ", bold("b"), italic("i"), linkTo("https://a.com/", "web"), linkToPage("story/2", "page")))
      button("Delete", "delete")
    }
  }

  override fun moreOf(kind: String, list: String, from: String, ask: Ask) = moreItems(next = if (from == "1") 2 else null) { item("item $from", open = "story/9") }

  override fun glance(kind: String, ask: Ask) = listOf(glanceItem("g", "Glance", "words", icon = "zap", button = "Go", action = "go"))

  override fun said(kind: String, ask: Ask) = listOf("Hi ${ask.inputs["name"]}", "line")

  override fun stored(kind: String) = listOf(Stored("count", "Count", "$count kept", 12), Stored("log", "Log", "fixed", clearable = false))

  override fun clear(kind: String, id: String) {
    if (id == "count") count = 0
  }
}

/** Private: only Leaf, as its maker signed it, gets an answer. */
class Private : LeafCardProvider() {
  override val onlyLeaf = true
  override fun cards() = listOf(LeafCard("secret", title = "Secret"))
  override fun draw(kind: String, ask: Ask) = card { text("secret") }
  override fun stored(kind: String) = emptyList<Stored>()
  override fun clear(kind: String, id: String) = Unit
}

/** Each line in is a provider, who's calling, a path and the question; each line out the answer, "null" or "error". Text goes as base64. */
fun main() {
  val phone = Context()
  val providers = mapOf("everything" to Everything(), "private" to Private())
  providers.values.forEach { it.attach(phone) }
  while (true) {
    val (name, caller, path, json) = (readlnOrNull() ?: return).split(' ')
    val provider = providers.getValue(name)
    provider.caller = caller
    fun plain(text: String) = String(Base64.getDecoder().decode(text))
    println(
      try {
        val answer = provider.call("leaf", plain(path), Bundle().apply { putString("json", plain(json)) })
        answer?.getString("xml")?.let { Base64.getEncoder().encodeToString(it.toByteArray()) } ?: "null"
      } catch (problem: Exception) {
        "error"
      },
    )
  }
}
