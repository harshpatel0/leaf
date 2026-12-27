// Copyright (c) 2026 Harsh Patel. MIT licence: https://github.com/harshpatel0/leaf/blob/master/tools/card-kits/LICENSE
// Make cards for Leaf without writing any XML. One file, nothing to install: copy it into your app and change the package.
//
//   class MyCards : LeafCardProvider() {
//     override fun cards() = listOf(LeafCard("hello", title = "Hello", icon = "smile"))
//     override fun draw(kind: String, ask: Ask) = card(summary = "Hello") { text("Hello!", style = Style.Big) }
//     override fun stored(kind: String) = emptyList<Stored>()
//     override fun clear(kind: String, id: String) = Unit
//   }
//
// and in the manifest, inside <application>:
//
//   <provider android:name=".MyCards" android:authorities="${applicationId}.leafcards" android:exported="true">
//     <intent-filter><action android:name="com.harshpatel.leaf.action.CARDS" /></intent-filter>
//   </provider>
//
// Text is escaped for you. What each part looks like: docs/MAKING_CARDS.md.
package com.harshpatel.leafcards

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import org.json.JSONObject

// ---------------------------------------------------------------- writing it down

/** The CardKit version this makes cards for. A Leaf with an older one keeps them off until the person using it says otherwise. */
const val CARDKIT = 3

class Element(private val tag: String, private val fields: List<Pair<String, Any?>> = emptyList(), private val children: List<Any?> = emptyList()) {
  /** The same, with one field changed (or left out). */
  internal fun with(field: String, value: Any?) = Element(tag, listOf(field to value) + fields.filter { it.first != field }, children)
  internal fun named(name: String) = Element(tag, listOf("name" to name) + fields.filter { it.first != "version" }, children)

  override fun toString(): String {
    val written = fields.filter { it.second != null }.joinToString("") { (key, value) -> " $key=\"${escape(value)}\"" }
    val inside = write(children)
    return if (inside.isEmpty()) "<$tag$written/>" else "<$tag$written>$inside</$tag>"
  }

  private fun write(child: Any?): String = when (child) {
    null -> ""
    is Element -> child.toString()
    is Iterable<*> -> child.joinToString("") { write(it) }
    else -> escape(child)
  }

  private fun escape(value: Any?): String = buildString {
    val text = value.toString()
    text.forEachIndexed { i, char ->
      when {
        char == '&' -> append("&amp;")
        char == '<' -> append("&lt;")
        char == '>' -> append("&gt;")
        char == '"' -> append("&quot;")
        char == '\n' -> append("&#10;")
        char == '\t' -> append(char)
        char < ' ' || char == '￾' || char == '￿' -> Unit
        // Half an emoji, as a text cut at a length can end with.
        char.isHighSurrogate() && text.getOrNull(i + 1)?.isLowSurrogate() != true -> Unit
        char.isLowSurrogate() && text.getOrNull(i - 1)?.isHighSurrogate() != true -> Unit
        else -> append(char)
      }
    }
  }
}

// ---------------------------------------------------------------- the parts of a card

/** Names in the XML are these in lower case. */
enum class Tone { Normal, Muted, Accent, Good, Warning, Bad }
enum class Style { Body, Big, Title, Small, Mono, Quote }
enum class Size { Small, Medium, Large }
enum class Gap { None, Small, Medium, Large }
enum class Align { Start, Centre, End, Spread }
enum class Shape { Card, Round, Plain }
enum class ButtonKind { Plain, Main, Danger }
enum class Show { Countdown, Ago, Clock }
enum class Keyboard { Text, Number, Email, Url }

private val Enum<*>.xml get() = name.lowercase()

@DslMarker annotation class LeafDsl

/** Words in a `text` that look different: `text(words("Read ", bold("this"), " first"))`. */
fun words(vararg pieces: Any): Any = pieces.toList()
fun bold(vararg words: Any): Any = Element("b", children = words.toList())
fun italic(vararg words: Any): Any = Element("i", children = words.toList())
fun strike(vararg words: Any): Any = Element("s", children = words.toList())
fun code(vararg words: Any): Any = Element("code", children = words.toList())
/** A link to a web page. */
fun linkTo(url: String, vararg words: Any): Any = Element("a", listOf("url" to url), words.toList())
/** A link to one of the card's own pages. */
fun linkToPage(page: String, vararg words: Any): Any = Element("a", listOf("open" to page), words.toList())

/**
 * What goes in a view, a row, a box… `action` is your own name for a tap, and `value` anything to go with it. Or `open`: one of the
 * card's pages, "story/12", which Leaf opens itself. `fullscreen`: give the card the whole screen.
 */
@LeafDsl
class Parts {
  internal val made = mutableListOf<Any?>()

  private fun add(tag: String, vararg fields: Pair<String, Any?>, children: List<Any?> = emptyList()) {
    made += Element(tag, fields.toList(), children)
  }

  fun text(words: Any, style: Style? = null, tone: Tone? = null, bold: Boolean? = null, strike: Boolean? = null, align: Align? = null, lines: Int? = null, grow: Boolean? = null) =
    add("text", "style" to style?.xml, "tone" to tone?.xml, "bold" to bold, "strike" to strike, "align" to align?.xml, "lines" to lines, "grow" to grow, children = listOf(words))
  fun icon(name: String, size: Size? = null, tone: Tone? = null) = add("icon", "name" to name, "size" to size?.xml, "tone" to tone?.xml)
  fun badge(words: String, tone: Tone? = null) = add("badge", "tone" to tone?.xml, children = listOf(words))
  /** [scroll]: swiped along, with [size] the width of the boxes, columns and pictures in it. */
  fun row(gap: Gap? = null, align: Align? = null, wrap: Boolean? = null, scroll: Boolean? = null, size: Size? = null, action: String? = null, value: Any? = null, open: String? = null, fullscreen: Boolean? = null, grow: Boolean? = null, parts: Parts.() -> Unit) =
    add("row", "gap" to gap?.xml, "align" to align?.xml, "wrap" to wrap, "scroll" to scroll, "size" to size?.xml, "action" to action, "value" to value, "open" to open, "fullscreen" to fullscreen, "grow" to grow, children = Parts().apply(parts).made)
  fun column(gap: Gap? = null, align: Align? = null, action: String? = null, value: Any? = null, open: String? = null, fullscreen: Boolean? = null, grow: Boolean? = null, parts: Parts.() -> Unit) =
    add("column", "gap" to gap?.xml, "align" to align?.xml, "action" to action, "value" to value, "open" to open, "fullscreen" to fullscreen, "grow" to grow, children = Parts().apply(parts).made)
  fun grid(columns: Int = 2, gap: Gap? = null, parts: Parts.() -> Unit) = add("grid", "columns" to columns, "gap" to gap?.xml, children = Parts().apply(parts).made)
  fun box(tone: Tone? = null, action: String? = null, value: Any? = null, open: String? = null, fullscreen: Boolean? = null, parts: Parts.() -> Unit) =
    add("box", "tone" to tone?.xml, "action" to action, "value" to value, "open" to open, "fullscreen" to fullscreen, children = Parts().apply(parts).made)
  fun stat(label: String, value: Any, change: String? = null, tone: Tone? = null, icon: String? = null) =
    add("stat", "label" to label, "value" to value, "change" to change, "tone" to tone?.xml, "icon" to icon)
  /** [value]: 0 to 1. */
  fun progress(value: Number, tone: Tone? = null) = add("progress", "value" to value, "tone" to tone?.xml)
  /** [value]: 0 to 1. */
  fun ring(value: Number, words: String? = null, label: String? = null, size: Size? = null, tone: Tone? = null) =
    add("ring", "value" to value, "label" to label, "size" to size?.xml, "tone" to tone?.xml, children = listOf(words))
  fun chart(values: List<Number>, labels: List<String>? = null, bars: Boolean = false, min: Number? = null, max: Number? = null, size: Size? = null, tone: Tone? = null, alt: String? = null) =
    add("chart", "type" to if (bars) "bars" else "line", "values" to values.joinToString(","), "labels" to labels?.joinToString(",") { it.replace(',', ' ') }, "min" to min, "max" to max, "size" to size?.xml, "tone" to tone?.xml, "alt" to alt)
  /** [at]: milliseconds since 1970. */
  fun time(at: Long, show: Show? = null, style: Style? = null, tone: Tone? = null) = add("time", "at" to at, "show" to show?.xml, "style" to style?.xml, "tone" to tone?.xml)
  /** [src]: a `content://` address in your own app. */
  fun image(src: String, alt: String, srcDark: String? = null, caption: String? = null, shape: Shape? = null, ratio: Number? = null, action: String? = null, value: Any? = null, open: String? = null, fullscreen: Boolean? = null) =
    add("image", "src" to src, "srcDark" to srcDark, "alt" to alt, "caption" to caption, "shape" to shape?.xml, "ratio" to ratio, "action" to action, "value" to value, "open" to open, "fullscreen" to fullscreen)
  /** [more]: it goes on from there (`moreOf`), and needs an [id]. [stories]: like headlines. */
  fun list(id: String? = null, more: Any? = null, stories: Boolean = false, items: Items.() -> Unit) =
    add("list", "id" to id, "more" to more, "look" to if (stories) "stories" else null, children = Items().apply(items).made)
  fun button(label: String, action: String, value: Any? = null, icon: String? = null, kind: ButtonKind? = null, confirm: String? = null) =
    add("button", "action" to action, "value" to value, "icon" to icon, "kind" to kind?.xml, "confirm" to confirm, children = listOf(label))
  /** A button Leaf sees to itself: open one of the card's pages, go full screen, copy or share. */
  fun does(label: String, open: String? = null, fullscreen: Boolean? = null, copy: String? = null, share: String? = null, icon: String? = null, kind: ButtonKind? = null) =
    add("button", "open" to open, "fullscreen" to fullscreen, "copy" to copy, "share" to share, "icon" to icon, "kind" to kind?.xml, children = listOf(label))
  fun switch(label: String, action: String, on: Boolean) = add("switch", "action" to action, "on" to on, children = listOf(label))
  /** [options]: each value, and what it's called. */
  fun choice(action: String, options: Map<String, String>, value: String?, label: String? = null, scroll: Boolean? = null) = add("choice", "action" to action, "value" to value, "label" to label, "scroll" to scroll, children = optionsOf(options))
  fun slider(label: String, action: String, value: Number, min: Number = 0, max: Number = 100, step: Number? = null, unit: String? = null) =
    add("slider", "action" to action, "value" to value, "min" to min, "max" to max, "step" to step, "unit" to unit, children = listOf(label))
  fun stepper(label: String, action: String, value: Number, min: Number? = null, max: Number? = null, step: Number? = null, unit: String? = null) =
    add("stepper", "action" to action, "value" to value, "min" to min, "max" to max, "step" to step, "unit" to unit, children = listOf(label))
  /** Somewhere to type. What's typed comes back in `ask.inputs[id]`. */
  fun input(id: String, label: String? = null, placeholder: String? = null, value: String? = null, action: String? = null, keyboard: Keyboard? = null, lines: Int? = null, paste: Boolean? = null, grow: Boolean? = null) =
    add("input", "id" to id, "paste" to paste, "label" to label, "placeholder" to placeholder, "value" to value, "action" to action, "keyboard" to keyboard?.xml, "lines" to lines, "grow" to grow)
  fun link(words: String, url: String) = add("link", "url" to url, children = listOf(words))
  fun divider() = add("divider")
}

@LeafDsl
class Items {
  internal val made = mutableListOf<Any?>()

  fun item(title: String, detail: String? = null, trailing: String? = null, icon: String? = null, image: String? = null, checked: Boolean? = null, progress: Number? = null, badge: String? = null, tone: Tone? = null, action: String? = null, value: Any? = null, open: String? = null, fullscreen: Boolean? = null) {
    val fields = listOf("detail" to detail, "trailing" to trailing, "icon" to icon, "image" to image, "checked" to checked, "progress" to progress, "badge" to badge, "tone" to tone?.xml, "action" to action, "value" to value, "open" to open, "fullscreen" to fullscreen)
    made += Element("item", fields, listOf(title))
  }
}

private fun optionsOf(options: Map<String, String>) = options.map { (value, name) -> Element("option", listOf("value" to value), listOf(name)) }

enum class Status(internal val xml: String) { Ok("ok"), NeedsSetup("needs_setup"), Error("error") }

/** A look for each view. Any that's missing borrows the nearest one there is. */
@LeafDsl
class Views {
  internal val made = mutableListOf<Any?>()
  private fun add(name: String, parts: Parts.() -> Unit) { made += Element(name, children = Parts().apply(parts).made) }
  fun pinned(parts: Parts.() -> Unit) = add("pinned", parts)
  fun half(parts: Parts.() -> Unit) = add("half", parts)
  fun collapsed(parts: Parts.() -> Unit) = add("collapsed", parts)
  fun expanded(parts: Parts.() -> Unit) = add("expanded", parts)
  fun fullscreen(parts: Parts.() -> Unit) = add("fullscreen", parts)
}

private fun cardOf(children: List<Any?>, summary: String?, title: String?, message: String?, refreshAfter: Int?, status: Status?, state: String?, pages: Map<String, Element>, go: String?, save: Map<String, Any>) =
  Element("card", listOf("version" to CARDKIT, "go" to go, "title" to title, "summary" to summary, "message" to message, "refreshAfter" to refreshAfter, "status" to status?.xml), listOf(state?.let { Element("state", children = listOf(it)) }) + saves(save) + pages.map { (name, page) -> page.named(name) } + children)

/** Settings to change along with an answer to a tap: a value, or a list of `option`s for one that has several. */
private fun saves(save: Map<String, Any>) = save.map { (key, value) -> if (value is List<*>) Element("setting", listOf("key" to key), value) else Element("setting", listOf("key" to key, "value" to value)) }

/** A card that looks the same in every view. [message]: a short toast after a tap. [state]: handed back next time.
 * [pages]: up to 10 to send along, so they open at once. [go]: where to go after a tap: "back", "start" or a page.
 * [save]: settings to change after a tap, by key. For one that's a list, all of it: `listOf(option("nrl", "NRL"))`. */
fun card(summary: String? = null, title: String? = null, message: String? = null, refreshAfter: Int? = null, status: Status? = null, state: String? = null, pages: Map<String, Element> = emptyMap(), go: String? = null, save: Map<String, Any> = emptyMap(), parts: Parts.() -> Unit) =
  cardOf(Parts().apply(parts).made, summary, title, message, refreshAfter, status, state, pages, go, save)

/** A card with a look for each view. */
fun cardWithViews(summary: String? = null, title: String? = null, message: String? = null, refreshAfter: Int? = null, status: Status? = null, state: String? = null, pages: Map<String, Element> = emptyMap(), go: String? = null, save: Map<String, Any> = emptyMap(), views: Views.() -> Unit) =
  cardOf(Views().apply(views).made, summary, title, message, refreshAfter, status, state, pages, go, save)

/** One of the card's pages. [title] goes next to Back. [state] replaces the card's. */
fun page(title: String? = null, message: String? = null, refreshAfter: Int? = null, status: Status? = null, state: String? = null, go: String? = null, save: Map<String, Any> = emptyMap(), parts: Parts.() -> Unit) =
  Element("page", listOf("version" to CARDKIT, "title" to title, "message" to message, "refreshAfter" to refreshAfter, "status" to status?.xml, "go" to go), listOf(state?.let { Element("state", children = listOf(it)) }) + saves(save) + Parts().apply(parts).made)

/** What comes next in a list. [next]: where to go on from after this; null at the end. */
fun moreItems(next: Any? = null, items: Items.() -> Unit) = Element("more", listOf("version" to CARDKIT, "next" to next), Items().apply(items).made)

// ---------------------------------------------------------------- settings, At a Glance, Leaf Assistant

/** One thing a setting can be. */
fun option(value: String, label: String, detail: String? = null, icon: String? = null, image: String? = null) =
  Element("option", listOf("value" to value, "detail" to detail, "icon" to icon, "image" to image), listOf(label))

/** What a setting can be, for `choicesFor`. [message]: said when there's nothing. */
fun found(options: List<Element>, message: String? = null) = Element("options", listOf("version" to CARDKIT, "message" to message), options)

/**
 * `on`: only shown while another setting is on ("alerts") or is something ("mode=train"). `ask`: the choices come from
 * `choicesFor`, which can go by the other settings. `search`: the same, by what's typed.
 */
object Setting {
  private fun of(type: String, key: String?, label: String, start: Any?, help: String?, on: String?, vararg more: Pair<String, Any?>, options: List<Any?> = emptyList()) =
    Element("setting", listOf("key" to key, "type" to type, "label" to label, "default" to start, "help" to help, "when" to on) + more, options)
  private fun marked(options: Map<String, String>, start: List<String>) = options.map { (value, name) -> Element("option", listOf("value" to value, "selected" to if (value in start) true else null), listOf(name)) }
  fun switch(key: String, label: String, start: Boolean, help: String? = null, on: String? = null) = of("switch", key, label, start, help, on)
  fun text(key: String, label: String, start: String = "", placeholder: String? = null, help: String? = null, on: String? = null, keyboard: Keyboard? = null) = of("text", key, label, start, help, on, "placeholder" to placeholder, "keyboard" to keyboard?.xml)
  fun number(key: String, label: String, start: Number, min: Number? = null, max: Number? = null, step: Number? = null, help: String? = null, on: String? = null, unit: String? = null) = of("number", key, label, start, help, on, "min" to min, "max" to max, "step" to step, "unit" to unit)
  fun choice(key: String, label: String, options: Map<String, String> = emptyMap(), start: String? = null, help: String? = null, on: String? = null, ask: Boolean? = null, search: Boolean? = null, placeholder: String? = null) =
    of("choice", key, label, start, help, on, "ask" to ask, "search" to search, "placeholder" to placeholder, options = optionsOf(options))
  /** Any of several: `ask.list(key)`. */
  fun many(key: String, label: String, options: Map<String, String> = emptyMap(), start: List<String> = emptyList(), help: String? = null, on: String? = null, ask: Boolean? = null, search: Boolean? = null, placeholder: String? = null) =
    of("many", key, label, null, help, on, "ask" to ask, "search" to search, "placeholder" to placeholder, options = marked(options, start))
  /** Theirs to add to, put in order and take from: `ask.list(key)`. [options] are suggestions; [typed]: anything they type can go in it. */
  fun list(key: String, label: String, options: Map<String, String> = emptyMap(), start: List<String> = emptyList(), help: String? = null, on: String? = null, ask: Boolean? = null, search: Boolean? = null, typed: Boolean? = null, max: Int? = null, placeholder: String? = null) =
    of("list", key, label, null, help, on, "ask" to ask, "search" to search, "typed" to typed, "max" to max, "placeholder" to placeholder, options = marked(options, start))
  /** "07:30", or empty. */
  fun time(key: String, label: String, start: String = "", help: String? = null, on: String? = null) = of("time", key, label, start, help, on)
  /** "2026-12-25", or empty. */
  fun date(key: String, label: String, start: String = "", help: String? = null, on: String? = null) = of("date", key, label, start, help, on)
  /** Sends [action] to the card, or opens one of its pages. [button]: what's on it. */
  fun button(label: String, action: String? = null, value: Any? = null, open: String? = null, button: String? = null, confirm: String? = null, danger: Boolean? = null, help: String? = null, on: String? = null) =
    of("button", null, label, null, help, on, "action" to action, "value" to value, "open" to open, "button" to button, "confirm" to confirm, "danger" to danger)
  fun section(label: String, on: String? = null) = of("section", null, label, null, null, on)
  fun note(words: String, on: String? = null) = of("note", null, words, null, null, on)
}

fun glanceItem(id: String, title: String, words: String? = null, icon: String? = null, at: Long? = null, until: Long? = null, button: String? = null, action: String? = null, value: Any? = null, open: String? = null) =
  Element("item", listOf("open" to open, "id" to id, "title" to title, "icon" to icon, "at" to at, "until" to until, "button" to button, "action" to action, "value" to value), listOf(words))

/** Something you keep, for Leaf's Settings → Card data. [size]: bytes, if you know. [clearable] false: it can't be erased from Leaf. */
class Stored(val id: String, val title: String, val detail: String? = null, val size: Long? = null, val clearable: Boolean = true)

/** Something to say to Leaf Assistant. [confirm]: asked before it's done. */
class Phrase(val id: String, val label: String, vararg val say: String, val confirm: String? = null)

/** [glance] and [phrases]: whether it has any, which Leaf only asks about then. */
class LeafCard(val kind: String, val title: String, val icon: String? = null, val about: String? = null, val half: Boolean = false, val settings: List<Element> = emptyList(), val glance: Boolean = false, val phrases: List<Phrase> = emptyList()) {
  init { require(Regex("[A-Za-z0-9_-]+").matches(kind)) { "A card's kind can only have letters, digits, - and _" } }
}

// ---------------------------------------------------------------- answering Leaf

/** What Leaf sent. [action] is null unless something was tapped (or said). [cardkit]: the CardKit version that Leaf has. */
class Ask(val cardkit: Int, val action: String?, val value: Any?, val inputs: Map<String, String>, private val settings: JSONObject, val state: String?) {
  fun text(setting: String, otherwise: String = ""): String = settings.optString(setting, otherwise)
  fun number(setting: String, otherwise: Double = 0.0): Double = settings.optDouble(setting, otherwise)
  /** What's in a `many` or `list` setting. */
  fun list(setting: String): List<String> = settings.optJSONArray(setting)?.let { all -> (0 until all.length()).map { all.optString(it) } }.orEmpty()
  fun isOn(setting: String, otherwise: Boolean = false): Boolean = settings.optBoolean(setting, otherwise)
}

abstract class LeafCardProvider : ContentProvider() {
  abstract fun cards(): List<LeafCard>

  /** How a card looks now. With an [Ask.action], do that first. */
  abstract fun draw(kind: String, ask: Ask): Element

  /** Everything you keep because of a card: counts, lists, history, a signed-in account. Nothing? An empty list. */
  abstract fun stored(kind: String): List<Stored>

  /** Erase one of those, for good. */
  abstract fun clear(kind: String, id: String)

  /**
   * True: only Leaf itself, as its maker signed it, gets an answer. Any app can call a provider, so switch this on for anything
   * private. Before Android 9 it can't be checked, so nobody gets one.
   */
  open val onlyLeaf = false

  /** One of the card's pages: "story/12" is [name] "story" and [id] "12". Null: there's no such page. */
  open fun drawPage(kind: String, name: String, id: String, ask: Ask): Element? = null

  /** What comes next in a list, from its `more` or the last `next`. Return `moreItems(next) { … }`. */
  open fun moreOf(kind: String, list: String, from: String, ask: Ask): Element? = null

  /** What a setting with `ask` or `search` can be. [typed]: what's been typed. Return `found(listOf(option(…)))`. */
  open fun choicesFor(kind: String, key: String, typed: String, ask: Ask): Element? = null

  /** The CardKit your cards need. Lower it if you've used nothing newer, and a Leaf that has that one keeps them on. */
  open val cardkit = CARDKIT

  /** What's worth a glance, usually nothing. For cards with `glance = true`. */
  open fun glance(kind: String, ask: Ask): List<Element> = emptyList()

  /** Someone said one of the phrases: do it, and return what Leaf should say, then any lines under it. */
  open fun said(kind: String, ask: Ask): List<String> = listOf("Done.")

  override fun call(method: String, path: String?, extras: Bundle?): Bundle? {
    if (method != "leaf" || (onlyLeaf && !isLeaf())) return null
    val xml = answer(path.orEmpty(), JSONObject(extras?.getString("json") ?: "{}")) ?: return null
    return Bundle().apply { putString("xml", xml.with("version", cardkit).toString()) }
  }

  private fun answer(path: String, sent: JSONObject): Element? {
    val cards = cards()
    if (path.isEmpty()) return Element("cards", listOf("version" to 1), cards.map(::describe))
    val card = cards.find { it.kind == path.substringBefore('/') } ?: return null
    val event = sent.optJSONObject("event")
    // Try again sends the same id: it's been done, so only show how things are now.
    val id = event?.optString("id").orEmpty()
    val again = id.isNotEmpty() && isRepeat(id)
    val typed = event?.optJSONObject("inputs") ?: sent.optJSONObject("inputs") ?: JSONObject()
    val ask = Ask(
      cardkit = sent.optInt("version", 1),
      action = if (again) null else (event ?: sent).optString("action").ifEmpty { null },
      value = event?.opt("value")?.takeIf { it != JSONObject.NULL },
      inputs = typed.keys().asSequence().associateWith { typed.optString(it) },
      settings = sent.optJSONObject("settings") ?: JSONObject(),
      state = if (sent.isNull("state")) null else sent.optString("state"),
    )
    return try {
      part(card, path.substringAfter('/', ""), sent, ask)
    } catch (problem: Throwable) {
      if (id.isNotEmpty() && !again) forget(id) // It wasn't done after all.
      throw problem
    }
  }

  private fun part(card: LeafCard, part: String, sent: JSONObject, ask: Ask): Element? =
    when (part) {
      "" -> draw(card.kind, ask)
      "page" -> {
        val page = sent.optString("page")
        drawPage(card.kind, page.substringBefore('/'), page.substringAfter('/', ""), ask) ?: page(status = Status.Error, message = "This page isn’t there any more.") {}
      }
      "options" -> choicesFor(card.kind, sent.optString("key"), sent.optString("query"), ask)
      "more" -> moreOf(card.kind, sent.optString("list"), sent.optString("from"), ask)
      "ataglance" -> Element("ataglance", listOf("version" to 1), glance(card.kind, ask))
      "data" -> {
        val ids = sent.optJSONArray("clear")
        val known = stored(card.kind).filter { it.clearable }.map { it.id }
        for (i in 0 until (ids?.length() ?: 0)) ids?.optString(i)?.takeIf { it in known }?.let { clear(card.kind, it) }
        Element("data", listOf("version" to 1), stored(card.kind).map { Element("item", listOf("id" to it.id, "title" to it.title, "size" to it.size, "clear" to it.clearable), listOf(it.detail)) })
      }
      "assistant" -> if (sent.optString("ask") == "actions") {
        Element("assistant", listOf("version" to 1), card.phrases.map { phrase -> Element("action", listOf("id" to phrase.id, "label" to phrase.label, "confirm" to phrase.confirm), phrase.say.map { Element("say", children = listOf(it)) }) })
      } else {
        val said = said(card.kind, ask)
        Element("reply", listOf("version" to 1, "say" to said.firstOrNull()), said.drop(1).map { Element("line", children = listOf(it)) })
      }
      else -> null
    }

  private fun describe(card: LeafCard) = Element(
    "card",
    listOf("kind" to card.kind, "title" to card.title, "icon" to card.icon, "about" to card.about, "half" to card.half, "ataglance" to card.glance, "assistant" to card.phrases.isNotEmpty(), "data" to true),
    card.settings,
  )

  private fun isLeaf(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P || callingPackage != LEAF) return false
    val certificate = LEAF_CERTIFICATE.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
    return requireNotNull(context).packageManager.hasSigningCertificate(LEAF, certificate, PackageManager.CERT_INPUT_SHA256)
  }

  /** Kept in storage, as Android can stop the app between a tap and its retry. */
  private fun isRepeat(id: String): Boolean = synchronized(LOCK) {
    val saved = requireNotNull(context).getSharedPreferences("leafcards", Context.MODE_PRIVATE)
    val done = saved.getString("done", "").orEmpty().split(' ')
    if (id in done) return true
    saved.edit().putString("done", (done + id).takeLast(50).joinToString(" ")).apply()
    return false
  }

  private fun forget(id: String) = synchronized(LOCK) {
    val saved = requireNotNull(context).getSharedPreferences("leafcards", Context.MODE_PRIVATE)
    saved.edit().putString("done", saved.getString("done", "").orEmpty().split(' ').filter { it != id }.joinToString(" ")).apply()
  }

  // A provider has to have these. Leaf doesn't use them.
  override fun onCreate() = true
  override fun query(uri: Uri, columns: Array<String>?, where: String?, args: Array<String>?, order: String?) = null
  override fun getType(uri: Uri): String? = null
  override fun insert(uri: Uri, values: ContentValues?): Uri? = null
  override fun delete(uri: Uri, where: String?, args: Array<String>?) = 0
  override fun update(uri: Uri, values: ContentValues?, where: String?, args: Array<String>?) = 0

  companion object {
    private val LOCK = Any()
    private const val LEAF = "com.harshpatel.leaf"
    private const val LEAF_CERTIFICATE = "254963c261745e154cc7dbb96659e988ebce4f76d0959283639fcafd9ef181d6"

    /** Call when a card has something new, and Leaf asks for it again. [authority]: the provider's, from the manifest. */
    fun changed(context: Context, authority: String, kind: String) {
      for (path in listOf(kind, "$kind/ataglance")) context.contentResolver.notifyChange(Uri.parse("content://$authority/$path"), null)
    }
  }
}
