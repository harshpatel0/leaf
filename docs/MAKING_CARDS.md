# Making cards for Leaf

You can put your own card on Leaf's Root page without changing Leaf. You describe the card, and Leaf draws it. There are two ways to provide one:

| | **Web card** | **App card** |
|---|---|---|
| Comes from | A server, in any language | An Android app |
| Good for | Things that live elsewhere: a home server, a website, a script | Things your app already knows on the phone |
| You need | A small server | One content provider |
| People add it by | Typing the address | Trusting your app, which shows up by itself |

**The card itself is the same either way.** Cards travel as XML, but you don't have to write any: a kit does it for you.

| You use | Kit |
|---|---|
| Python | [`leafcards`](../tools/card-kits/python/README.md), a package. Its README is all you need to start |
| TypeScript or JavaScript (Bun, Deno, Workers, Node with a `fetch` server) | [`leafcards.ts`](../tools/card-kits/leafcards.ts), one file to copy |
| Kotlin, in an Android app | [`LeafCards.kt`](../tools/card-kits/LeafCards.kt), one file to copy |
| Anything else | Write the XML below, and [check it](#5-check-it) |

A kit escapes your text, closes every tag, refuses fields that don't exist, answers each address, and ignores a tap that's sent twice. The parts have the same names as the XML, apart from a few that would clash with the language (`rows` and `field` in Python, `toggle` in TypeScript).

Read [the card](#1-the-card), then either [web](#2-a-web-card) or [app](#3-an-app-card). At a Glance, Leaf Assistant and settings are [extras](#4-extras) you can add later.

Every field and limit is in [EXTERNAL_CARDS.md](EXTERNAL_CARDS.md). The examples here make a card that counts glasses of water.

## 1. The card

Leaf asks your source questions. Each question goes to an address, with some JSON, and you answer with XML. A card needs two of them:

| Address | Leaf wants to know | You answer |
|---|---|---|
| your source itself | Which cards do you have? | `<cards>` |
| `/water` | What does the water card look like? Or: someone tapped it, now what does it look like? | `<card>` |

**Which cards you have:**

```xml
<cards version="1" name="My server">
  <card kind="water" title="Water" icon="droplet" half="true" about="Glasses of water today."/>
</cards>
```

`name` shows at the bottom of each card, with your address after it: “My server (192.168.1.20:18081)”. Add `image="/icon.png"` for a small square picture beside it, which your server has to answer like any other picture. In the kits, both go to `Cards`: `Cards("My server", image="/icon.png")`.

`kind` is the card's name in addresses: letters, digits, `-` and `_`. Don't change it later, because cards people have added point at it. `half="true"` lets the card be half width.

**What it looks like:**

```xml
<card version="1" summary="3 of 8 glasses" refreshAfter="900">
  <pinned>
    <text tone="muted" grow="true">3 of 8</text>
    <button icon="plus" action="drink">Add</button>
    <progress value="0.375"/>
  </pinned>
  <half>
    <text style="big">3 of 8</text>
  </half>
  <collapsed>
    <row align="spread">
      <text style="big">3 of 8</text>
      <button icon="plus" kind="main" action="drink">Add</button>
    </row>
  </collapsed>
  <expanded>
    <text style="big">3 of 8 glasses</text>
    <progress value="0.375"/>
    <row>
      <button icon="plus" kind="main" action="drink">Add a glass</button>
      <button action="reset" confirm="Start again from zero?">Reset</button>
    </row>
  </expanded>
</card>
```

### Views

Send every view in one answer, so opening the card is instant.

| View | When it shows |
|---|---|
| `<collapsed>` | The card is folded |
| `<half>` | Folded and half width: one big number or idea |
| `<expanded>` | The card is open |
| `<fullscreen>` | It fills the screen |
| `<pinned>` | One row on Tiles, when the card is pinned |

You don't need them all. Leaf uses the nearest view you did send, and a pin without `<pinned>` shows `summary`. For the simplest card, put parts straight inside `<card>` with no views.

### Parts

| To show | Use |
|---|---|
| Words | `<text style="big" tone="muted">Hello</text>` |
| An icon | `<icon name="droplet" tone="accent"/>` |
| Things side by side, or stacked | `<row>…</row>`, `<column>…</column>` |
| Things in even columns (1 to 4) | `<grid columns="2">…</grid>` |
| A tinted box around things | `<box tone="warning">…</box>` |
| A small label | `<badge tone="good">Live</badge>` |
| A number that matters | `<stat label="Inside" value="22°" change="+1.5" tone="good" icon="thermometer"/>` |
| A bar | `<progress value="0.4"/>` |
| A ring | `<ring value="0.4" label="Used">40%</ring>` |
| A chart (`line` or `bars`) | `<chart type="bars" values="3,5,2" labels="Mon,Tue,Wed"/>` |
| A time Leaf keeps ticking | `<time at="1798182000000" show="countdown"/>` (or `ago`, `clock`) |
| A list | `<list><item icon="check" detail="Yesterday" trailing="$4">Coffee</item></list>` |
| A to-do list | `<list><item checked="true" action="done" value="7">Bread</item></list>` |
| A picture | `<image src="/chart.png" alt="This week"/>` |
| A line between things | `<divider/>` |
| A button | `<button icon="plus" kind="main" action="drink">Add</button>` |
| A switch | `<switch on="true" action="lights">Lights</switch>` |
| A choice of a few, or tabs | `<choice value="day" action="tab"><option value="day">Day</option><option value="week">Week</option></choice>` |
| A slider | `<slider value="40" min="0" max="100" step="5" unit="%" action="level">Level</slider>` |
| A number with − and + | `<stepper value="2" min="0" max="10" action="count">Count</stepper>` |
| Something to type in | `<input id="note" label="Note" action="save"/>` (`paste="true"` adds a paste button) |
| Words picked out, and links among them | `<text>Read <b>this</b>, or <a url="https://example.com">the original</a></text>` |
| Headlines | `<list look="stories"><item trailing="2 h ago" detail="What happened" image="/a.png" open="story/1">A headline</item></list>` |
| A row you swipe along | `<row scroll="true" size="medium"><box><text>One</text></box><box><text>Two</text></box></row>` |
| Copy or share | `<button icon="copy" copy="The words to copy">Copy</button>` (or `share="…"`) |
| A web link (`https` only) | `<link url="https://example.com">More</link>` |

- `style`: `big`, `title`, `body`, `small`, `mono`, `quote`
- Inside `<text>`: `<b>`, `<i>`, `<s>`, `<code>`, and `<a>` with a `url` or a page to `open`.
- `<choice scroll="true">` keeps lots of tabs on one line. `<image caption="…">` puts words under a picture.
- `<text>` also takes `bold="true"`, `strike="true"` and `align` (`start`, `centre`, `end`).
- An `<item>` also takes `progress`, `badge`, `tone` and a small picture, `image`.
- Give a `<row>`, `<column>`, `<box>` or `<image>` an `action` to make all of it a button.
- `<input lines="4">` is a bigger box to type in.
- `tone`: `normal`, `muted`, `accent`, `good`, `warning`, `bad`

You choose from names like these, never colours or sizes, so your card fits every Leaf theme.

<details>
<summary>Icon names</summary>

`activity` `alarm-clock` `alert` `apple` `archive` `arrow-down` `arrow-left` `arrow-right` `arrow-up` `baby` `back` `bars` `bath` `battery` `bed` `beer` `bell` `bike` `bluetooth` `book` `bookmark` `bot` `box` `briefcase` `bug` `bus` `calendar` `camera` `car` `cat` `chart` `check` `circle-check` `clock` `cloud` `cloud-sun` `code` `coffee` `compass` `copy` `cpu` `credit-card` `crown` `database` `dog` `dollar` `door` `download` `droplet` `dumbbell` `edit` `egg` `eye` `fan` `file` `film` `filter` `flag` `flame` `flower` `fog` `folder` `footprints` `fuel` `game` `gift` `git` `globe` `grid` `hammer` `hard-drive` `headphones` `heart` `heater` `hourglass` `house` `image` `inbox` `info` `key` `keyboard` `lamp` `laptop` `leaf` `lightbulb` `lightning` `link` `list` `lock` `lock-open` `mail` `map` `map-pin` `message` `mic` `minus` `monitor` `moon` `music` `mute` `navigation` `newspaper` `package` `paint` `parking` `pause` `percent` `phone` `pie` `piggy` `pill` `pizza` `plane` `play` `plug` `plus` `power` `printer` `question` `radio` `rain` `receipt` `recycle` `refresh` `repeat` `router` `ruler` `scale` `school` `scissors` `search` `send` `server` `settings` `share` `shield` `ship` `shopping-cart` `signal` `skip` `smartphone` `smile` `snow` `snowflake` `sofa` `sparkles` `speaker` `star` `stethoscope` `store` `sun` `sunrise` `sunset` `tag` `target` `terminal` `thermometer` `thumbs` `ticket` `timer` `train` `trash` `tree` `trending-down` `trending-up` `trophy` `truck` `tv` `umbrella` `upload` `user` `users` `utensils` `video` `volume` `wallet` `warning` `watch` `wifi` `wifi-off` `wind` `wrench` `x` `zap`

</details>

### Taps

`action` is any name you like. When someone taps the button, Leaf sends it to the card's address:

```json
{
  "version": 1,
  "ask": "event",
  "card": "k3v9x2",
  "locale": "en-AU",
  "timeZone": "Australia/Perth",
  "settings": {},
  "state": null,
  "event": { "id": "e-81f2", "action": "drink", "value": null, "inputs": {} }
}
```

Do the thing, then answer with the whole card as it looks now. Without a tap, `ask` is `render` and there's no `event`.

- `value` is the button's own `value`, or where a switch, slider, stepper or choice was put. A slider or stepper sends only the number it ends on. `inputs` has what was typed, by the input's `id`.
- **Try again sends the same `event.id`.** If counting something twice matters, remember the last id and ignore a repeat.
- `confirm="…"` on a button makes Leaf ask that question first.

### Pages

A card can have more than one page, such as a list and the article you tapped in it. Give anything you can tap an `open` with the page's name, and Leaf goes there:

```python
from leafcards import Cards, bold, button, card, item, more, page, rows, text

cards = Cards("My server")
stories = [f"Story {n}" for n in range(1, 41)]

def headlines(start):
    return [item(title, open=f"story/{start + i}", fullscreen=True) for i, title in enumerate(stories[start:start + 10])]

@cards.card("news", title="News", icon="newspaper")
def news(ask):
    return card(rows(*headlines(0), id="feed", more=10, look="stories"))

@news.page("story")          # draws story/0, story/1…
def story(ask, id):
    if not id.isdigit() or int(id) >= len(stories):
        return None          # there's no such page
    title = stories[int(id)]
    return page(text(title, style="big"), text(["All about ", bold(title), "."]), button("Share", share=title), title="News")

@news.more("feed")           # the list goes on from here
def older(ask, start):
    start = int(start)
    return more(headlines(start), next=start + 10 if start + 10 < len(stories) else None)

@news.stores
def kept(ask):
    return []
```

- **Leaf keeps track of where you are**, and says which page in every question (`ask.page`). You don't have to remember anything. Back, and Android's own back, never need your server.
- **`fullscreen=True`** gives the page the whole screen. A page opened from a folded or half-width card always gets it.
- **To open a page with no wait**, send it along: `card(…, pages={"story/0": page(…)})`. Up to 10.
- **A tap on a page** comes to the page's function. Do it, and return the page as it is now. The card itself is asked for again when you go back.
- **`page(…, go="back")`** after a tap leaves the page, such as after Delete. `go` can also be `"start"` or another page. It only works in answer to a tap, so a refresh never moves anyone.
- **A long list** needs an `id` and `more`: where to go on from, as any text or number. Full screen, Leaf asks for the rest as you scroll; elsewhere there's a Show more button.

In TypeScript these are `pages` and `more` in the card's options, with `page()`, `feed()` and `moreItems()`. In Kotlin they're `drawPage` and `moreOf`. [`news.ts`](../tools/remote-cards/news.ts) is Leaf's News card made this way.

### Remembering things

There are two ways. Keep them yourself, as the water card does, or put a little text in `<state>`: Leaf saves it with the card and sends it back as `state` every time. `state` suits which tab is open. It isn't for secrets.

### Mistakes to avoid

- **Escape what you put in.** `&` and `<` must be `&amp;` and `&lt;`, and quotes matter inside attributes. Use your language's escaping function on every value.
- **One mistake fails the whole answer.** Leaf then says what's wrong and on which line, and keeps showing the last good card.
- **`refreshAfter` is in seconds**, 60 at least. Without it, Leaf only asks when the card comes into view.

## 2. A web card

Install the Python kit from a copy of this repo with `pip install ./tools/card-kits/python`, and save this as `water.py`:

```python
from leafcards import Cards, button, card, progress, row, stored_item, text

GOAL = 8
glasses = 0
cards = Cards("My server")


@cards.card("water", title="Water", icon="droplet", half=True, about="Glasses of water today.")
def water(ask):
    global glasses
    if ask.action == "drink":
        glasses += 1
    elif ask.action == "reset":
        glasses = 0
    count = text(f"{glasses} of {GOAL}", style="big")
    add = button("Add", "drink", icon="plus", kind="main")
    bar = progress(min(1, glasses / GOAL))
    return card(
        summary=f"{glasses} of {GOAL} glasses",
        refresh_after=900,
        pinned=[text(f"{glasses} of {GOAL}", tone="muted", grow=True), add, bar],
        half=count,
        collapsed=row(count, add, align="spread"),
        expanded=[count, bar, row(add, button("Reset", "reset", confirm="Start again from zero?"))],
    )


@water.stores  # What you keep, for Settings → Card data in Leaf
def kept(ask):
    global glasses
    if "glasses" in ask.clear:
        glasses = 0
    return [stored_item("glasses", "Glasses of water", f"{glasses} today")] if glasses else []


if __name__ == "__main__":
    cards.run(port=18081)
```

<details>
<summary>The same in TypeScript</summary>

```ts
import { button, card, Cards, progress, row, text } from './leafcards';

const GOAL = 8;
let glasses = 0;

export const cards = new Cards('My server');
cards.card('water', { title: 'Water', icon: 'droplet', half: true, about: 'Glasses of water today.' }, (ask) => {
  if (ask.action === 'drink') glasses += 1;
  if (ask.action === 'reset') glasses = 0;
  const count = text(`${glasses} of ${GOAL}`, { style: 'big' });
  const add = button('Add', 'drink', { icon: 'plus', kind: 'main' });
  const bar = progress(Math.min(1, glasses / GOAL));
  return card({
    summary: `${glasses} of ${GOAL} glasses`,
    refreshAfter: 900,
    pinned: [text(`${glasses} of ${GOAL}`, { tone: 'muted', grow: true }), add, bar],
    half: count,
    collapsed: row({ align: 'spread' }, count, add),
    expanded: [count, bar, row({}, add, button('Reset', 'reset', { confirm: 'Start again from zero?' }))],
  });
});

if (import.meta.main) Bun.serve({ port: 18081, hostname: '0.0.0.0', fetch: cards.fetch });
```

</details>

<details>
<summary>The same without a kit, to copy into another language</summary>

```python
import json
from html import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

GOAL = 8
glasses = 0
last_event = None

CARDS = """<cards version="1" name="My server">
  <card kind="water" title="Water" icon="droplet" half="true" about="Glasses of water today."/>
</cards>"""


def water(ask):
    global glasses, last_event
    event = ask.get("event")
    if event and event["id"] != last_event:  # Try again sends the same id
        last_event = event["id"]
        if event["action"] == "drink":
            glasses += 1
        elif event["action"] == "reset":
            glasses = 0
    count = escape(f"{glasses} of {GOAL}")
    add = '<button icon="plus" kind="main" action="drink">Add</button>'
    bar = f'<progress value="{min(1, glasses / GOAL)}"/>'
    return f"""<card version="1" summary="{count} glasses" refreshAfter="900">
  <pinned><text tone="muted" grow="true">{count}</text>{add}{bar}</pinned>
  <half><text style="big">{count}</text></half>
  <collapsed><row align="spread"><text style="big">{count}</text>{add}</row></collapsed>
  <expanded>
    <text style="big">{count} glasses</text>
    {bar}
    <row>{add}<button action="reset" confirm="Start again from zero?">Reset</button></row>
  </expanded>
</card>"""


PAGES = {"/": lambda ask: CARDS, "/water": water}


class Cards(BaseHTTPRequestHandler):
    def do_POST(self):
        ask = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        page = PAGES.get(self.path)
        body = page(ask).encode() if page else b"No card here"
        self.send_response(200 if page else 404)
        self.send_header("Content-Type", "application/xml; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 18081), Cards).serve_forever()
```

</details>

**1. Run it and check it answers:**

```bash
python3 water.py
bun tools/check-cards.ts http://localhost:18081
```

[Check it](#5-check-it) says more about the second line. The server listens on `0.0.0.0`, which lets other devices on your network use it, as your phone needs. Anyone who can reach it can use it, so don't run it like this on a public network.

**2. Switch it on in Leaf.** Settings → Backup & advanced → **Remote cards**. For a plain `http` address like this one, also switch on **Allow http**.

**3. Add it.** Settings → Cards & data → Remote cards. Type your computer's address and port, such as `192.168.1.20:18081`, and tap Find. The eye shows a preview, and a mistake in your XML shows there too.

**4. Put it on Root** from Add widget.

### Putting it online

- **Use `https`.** Plain `http` only works on your home network and Tailscale: private addresses, `*.local`, `*.ts.net` and bare names.
- Your address can have a path. With `https://example.com/leaf`, the card is at `https://example.com/leaf/water`.
- **Without [access keys](#access-keys), anyone who finds the address can see the card and use its buttons.**
- Answer directly: Leaf doesn't follow redirects. If you're busy, answer `429` or `503` with `Retry-After`.
- Pictures have to come from the same host as the card.
- Answer within 10 seconds, and with no more than 256 KB.

## 3. An app card

Your app needs a content provider that Leaf can call. Android starts your app to answer if it isn't running, so there's nothing to keep alive.

**1. Say it's there**, in `AndroidManifest.xml` inside `<application>`. The authority has to be unique, so start it with your package name:

```xml
<provider
    android:name=".WaterCards"
    android:authorities="com.example.water.leafcards"
    android:exported="true">
    <intent-filter>
        <action android:name="com.harshpatel.leaf.action.CARDS" />
    </intent-filter>
</provider>
```

**2. Answer.** Copy [`LeafCards.kt`](../tools/card-kits/LeafCards.kt) into your app, and:

```kotlin
package com.example.water

import android.content.Context
import com.harshpatel.leafcards.*

class WaterCards : LeafCardProvider() {
  override fun cards() = listOf(LeafCard("water", title = "Water", icon = "droplet", half = true, about = "Glasses of water today."))

  override fun draw(kind: String, ask: Ask): Element {
    val context = requireNotNull(context)
    when (ask.action) {
      "drink" -> setGlasses(context, glasses(context) + 1)
      "reset" -> setGlasses(context, 0)
    }
    val glasses = glasses(context)
    val count = "$glasses of $GOAL"
    val full = minOf(1.0, glasses / GOAL.toDouble())
    return cardWithViews(summary = "$count glasses") {
      pinned { text(count, tone = Tone.Muted, grow = true); button("Add", "drink", icon = "plus"); progress(full) }
      half { text(count, style = Style.Big) }
      collapsed { row(align = Align.Spread) { text(count, style = Style.Big); button("Add", "drink", icon = "plus", kind = ButtonKind.Main) } }
      expanded {
        text("$count glasses", style = Style.Big)
        progress(full)
        row {
          button("Add", "drink", icon = "plus", kind = ButtonKind.Main)
          button("Reset", "reset", confirm = "Start again from zero?")
        }
      }
    }
  }

  /** What you keep, for Settings → Card data in Leaf. */
  override fun stored(kind: String): List<Stored> {
    val glasses = glasses(requireNotNull(context))
    return if (glasses == 0) emptyList() else listOf(Stored("glasses", "Glasses of water", "$glasses today"))
  }

  override fun clear(kind: String, id: String) = setGlasses(requireNotNull(context), 0)

  companion object {
    private const val GOAL = 8

    fun glasses(context: Context): Int = context.getSharedPreferences("water", Context.MODE_PRIVATE).getInt("glasses", 0)

    /** Use this from the rest of the app too: it tells Leaf there's something new. */
    fun setGlasses(context: Context, glasses: Int) {
      context.getSharedPreferences("water", Context.MODE_PRIVATE).edit().putInt("glasses", glasses).apply()
      LeafCardProvider.changed(context, "com.example.water.leafcards", "water")
    }
  }
}
```

<details>
<summary>The same without the kit, to follow in Java</summary>

`path` is the address without your source's part: empty for the list of cards, then `water`. The JSON and XML are the same as a server's.

```kotlin
package com.example.water

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Bundle
import org.json.JSONObject

class WaterCards : ContentProvider() {
  override fun call(method: String, path: String?, extras: Bundle?): Bundle? {
    if (method != "leaf") return null
    val ask = JSONObject(extras?.getString("json") ?: "{}")
    val xml = when (path) {
      null, "" -> CARDS
      "water" -> water(ask)
      else -> return null
    }
    return Bundle().apply { putString("xml", xml) }
  }

  private fun water(ask: JSONObject): String {
    val context = requireNotNull(context)
    val event = ask.optJSONObject("event")
    val saved = context.getSharedPreferences("water", Context.MODE_PRIVATE)
    if (event != null && event.getString("id") != saved.getString("lastEvent", null)) { // Try again sends the same id
      saved.edit().putString("lastEvent", event.getString("id")).apply()
      when (event.getString("action")) {
        "drink" -> setGlasses(context, glasses(context) + 1)
        "reset" -> setGlasses(context, 0)
      }
    }
    val glasses = glasses(context)
    val count = "$glasses of $GOAL"
    val add = """<button icon="plus" kind="main" action="drink">Add</button>"""
    val bar = """<progress value="${minOf(1.0, glasses / GOAL.toDouble())}"/>"""
    return """
      <card version="1" summary="$count glasses">
        <pinned><text tone="muted" grow="true">$count</text>$add$bar</pinned>
        <half><text style="big">$count</text></half>
        <collapsed><row align="spread"><text style="big">$count</text>$add</row></collapsed>
        <expanded>
          <text style="big">$count glasses</text>
          $bar
          <row>$add<button action="reset" confirm="Start again from zero?">Reset</button></row>
        </expanded>
      </card>
    """.trim()
  }

  companion object {
    private const val GOAL = 8
    private const val CARDS = """<cards version="1"><card kind="water" title="Water" icon="droplet" half="true" about="Glasses of water today."/></cards>"""

    fun glasses(context: Context): Int = context.getSharedPreferences("water", Context.MODE_PRIVATE).getInt("glasses", 0)

    /** Use this from the rest of the app too: it tells Leaf there's something new. */
    fun setGlasses(context: Context, glasses: Int) {
      context.getSharedPreferences("water", Context.MODE_PRIVATE).edit().putInt("glasses", glasses).apply()
      context.contentResolver.notifyChange(Uri.parse("content://com.example.water.leafcards/water"), null)
    }
  }

  // A provider has to have these. Leaf doesn't use them.
  override fun onCreate() = true
  override fun query(uri: Uri, columns: Array<String>?, where: String?, args: Array<String>?, order: String?) = null
  override fun getType(uri: Uri) = null
  override fun insert(uri: Uri, values: ContentValues?) = null
  override fun delete(uri: Uri, where: String?, args: Array<String>?) = 0
  override fun update(uri: Uri, values: ContentValues?, where: String?, args: Array<String>?) = 0
}
```

If you put in text that isn't yours (a song title, a name), run it through `TextUtils.htmlEncode` first.

</details>

**3. Check it answers**, with the phone plugged in:

```bash
adb shell "content call --uri content://com.example.water.leafcards --method leaf --arg water --extra json:s:{}"
```

You can save the XML it prints to a file and [check it](#5-check-it).

**4. Trust it in Leaf.** Settings → Cards & data → **App cards**. Your app is listed once it's installed. Switch it on, then put the card on Root from Add widget. Remote cards doesn't have to be on.

### Good to know

- **Say when something changes** with `LeafCardProvider.changed` (or `notifyChange` without the kit), as `setGlasses` does. A card that's showing updates within about 10 seconds, so you don't need `refreshAfter`. Call it when your data changes, not every time you're asked.
- `call` runs on a background thread, so reading a database is fine. Leaf stops waiting after 5 seconds: answer with what you have, then say it changed when the rest arrives.
- **Keep signing with the same key.** If the signature changes, Leaf switches your app off and asks for trust again. That includes moving from a debug to a release build.
- Your app's name and icon always show on the card, as Android gives them.
- A picture's `src` is a full `content://` address of a provider in your own app.
- **Any app can call an exported provider.** If your card shows something private, set `override val onlyLeaf = true` with the kit. Without it, check who's asking first:

```kotlin
private fun isLeaf(): Boolean {
  val leaf = "com.harshpatel.leaf"
  val certificate = "254963c261745e154cc7dbb96659e988ebce4f76d0959283639fcafd9ef181d6"
  val bytes = certificate.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
  // Needs Android 9 (API 28).
  return callingPackage == leaf &&
    requireNotNull(context).packageManager.hasSigningCertificate(leaf, bytes, PackageManager.CERT_INPUT_SHA256)
}
```

`tools/app-cards/` is a complete small app you can build and install.

## 4. Extras

These work the same for web and app cards. Each kit has them too: see the [Python README](../tools/card-kits/python/README.md#settings-at-a-glance-and-leaf-assistant), or the comments in the other two.

### Settings

Put fields inside the card in your `<cards>` answer, and Leaf adds them to the card's settings. Their values arrive as `settings` in every question about the card:

```xml
<card kind="water" title="Water" icon="droplet">
  <setting key="goal" type="number" label="Glasses a day" default="8" min="1" max="20" step="1"/>
  <setting key="unit" type="choice" label="Show as" default="glasses">
    <option value="glasses">Glasses</option>
    <option value="litres">Litres</option>
  </setting>
</card>
```

| `type` | For | Arrives as |
|---|---|---|
| `switch` | On or off | `true` |
| `text` | Typing | `"6000"` |
| `number` | A number with − and + | `8` |
| `choice` | One of several | `"litres"` |
| `many` | Any of several | `["mon", "tue"]` |
| `list` | A list of their own, to add to, put in order and take from | `["cba", "bhp"]` |
| `time`, `date` | The phone's own pickers | `"07:30"`, `"2026-12-25"`, or empty |
| `section`, `note` | A heading, or a line of words | |
| `button` | Doing something, or opening one of your pages | |

Add `when="alerts"` to show a setting only while another is on, or `when="unit=litres"` while it has that value.

**Choices only you know**, such as teams or stocks: use `search="true"` (or `ask="true"` when there's nothing to type) and answer `/water/options`. With the Python kit:

```python
from leafcards import Cards, card, found, list_setting, option, text

cards = Cards("Stocks")
KNOWN = {"CBA": "Commonwealth Bank", "BHP": "BHP Group", "WES": "Wesfarmers"}

@cards.card("stocks", title="Stocks", settings=[list_setting("symbols", "Stocks", search=True, max=20)])
def stocks(ask):
    return card(*[text(KNOWN.get(symbol, symbol)) for symbol in ask.settings["symbols"]] or [text("Add a stock in settings.")])

@stocks.options("symbols")
def find(ask, typed):
    return found([option(symbol, symbol, detail=name) for symbol, name in KNOWN.items() if typed.lower() in f"{symbol} {name}".lower()], "No stock by that name.")

cards.run(port=18084)
```

**Changing a setting from the card itself:** answer a tap with what it is now, such as `card(…, save={"unit": "litres"})`. For a `many` or `list`, send the whole list of options.

### At a Glance

Add `ataglance="true"` to the card in `<cards>`. While Tiles is showing, Leaf asks `/water/ataglance`:

```xml
<ataglance version="1" refreshAfter="1800">
  <item id="behind" icon="droplet" title="Time for some water" button="Had one" action="drink">3 of 8 so far</item>
</ataglance>
```

Most of the time there should be nothing worth interrupting for, so answer `<ataglance version="1"/>`. The button is sent to this same address as an `event`, and you answer with the new `<ataglance>`. Tapping the item opens the card.

### Stored data

If you keep anything because of the card, say so. Leaf lists it under Settings → Card data with a Clear button, the same as for its own cards.

```python
@water.stores
def kept(ask):
    global glasses
    if "glasses" in ask.clear:  # Clear was tapped: erase it first
        glasses = 0
    return [stored_item("glasses", "Glasses of water", f"{glasses} today")] if glasses else []
```

In TypeScript it's `stored: (ask) => [storedItem(…)]` in the card's options. In Kotlin, every provider has to have `stored` and `clear`. Without a kit, add `data="true"` to the card and answer `/water/data`: see [the reference](EXTERNAL_CARDS.md#stored-data).

### Access keys

For a web card that's private. They're optional: without them, your server is open to anyone who can reach it. You give each person a key, they put it in Leaf once, and from then on everything between Leaf and your server is encrypted with it, pictures too. The key itself is never sent, so it's safe over plain `http` at home.

```bash
pip install "./tools/card-kits/python[keys]"
python -m leafcards sam     # makes a key for Sam
```

```python
import json, os
from leafcards import Cards, card, not_for_you, text

cards = Cards("My server", keys=json.loads(os.environ["LEAF_KEYS"]))  # ["leaf1_sam_…", "leaf1_kim_…"]

@cards.card("bank", title="Savings")
def bank(ask):
    if ask.person != "sam":
        raise not_for_you()
    return card(text("Only Sam sees this"))

```

- **Keys are for the whole server.** Without one, it says nothing at all, not even which cards it has. When someone adds the address, Leaf asks them for their key first. For cards anyone can have, run a second server at another address, or [another path on the same port](../tools/card-kits/README.md#several-servers-on-one-port).
- **`ask.person`** is whose key it is. Cards can show each person something different, or turn them away with `not_for_you()`.
- **To take a key back**, remove it from the list. `keys` can also be a function that looks one up by name, for a database.
- **Keep keys out of your code and out of git.** Anyone with a key is that person.
- **Sending it to someone:** `your.address:18081#leaf1_sam_…` adds the server and the key in one paste. Use something private, like an encrypted chat.
- **Over the internet, use `https` as well.** The reference says [what a key does and doesn't cover](EXTERNAL_CARDS.md#access-keys).
- Leaf doesn't save these cards' answers or `state`, so after a restart they're empty until your server answers. Keep anything that matters on the server.
- Pictures: give `Cards` a `picture=` function that returns a picture's bytes.
- With another web framework, use `cards.handle(path, body, leaf_key_header)`, which looks after all of this.

**App cards don't need keys**: Android carries the question straight to your app. Your app does its own sign-in on its own screens. For anything private, set `onlyLeaf` to true in the Kotlin kit, so no other app can ask.

### CardKit versions

What cards can be made of has its own version, apart from Leaf's. It's the `version` on every answer, and it's 3 now.

| CardKit | Added |
|---|---|
| 1 | The first cards |
| 2 | Access keys and stored data |
| 3 | Pages, lists that go on, bold text and links, rows that scroll, copy, share and paste |

- **A Leaf that's newer than your card is fine.** Nothing is ever taken away.
- **A Leaf that's older than your card keeps it switched off**, and says which version it needs. People can choose to use it anyway, knowing parts may be missing.
- A kit writes its own version. If you've used nothing newer than CardKit 2, say `Cards("My server", cardkit=2)` and more people can use your cards. `ask.cardkit` is what the Leaf that's asking has.

### Leaf Assistant

Add `assistant="true"` to the card in `<cards>`. Leaf asks `/water/assistant` two kinds of question. With `"ask": "actions"`, it wants to know what people can say:

```xml
<assistant version="1">
  <action id="drink" label="Add a glass of water">
    <say>I drank a glass of water</say>
    <say>add {number} glasses of water</say>
  </action>
  <action id="reset" label="Reset the water count" confirm="Start again from zero?">
    <say>reset my water</say>
  </action>
</assistant>
```

When someone says one of those, you get `"ask": "run"` with the action and what filled the `{blanks}`:

```json
{ "ask": "run", "id": "e-93c1", "action": "drink", "inputs": { "number": "2" } }
```

Do it, and answer with what Leaf should say:

```xml
<reply version="1" say="Done. That’s 5 of 8."><line>3 to go</line></reply>
```

- List the main ways to say it. Leaf handles small differences, like "could you", "switch" for "turn", and plurals.
- A blank can hold anything, as text ("two", "a few"), so check it.
- Use `confirm` for anything that's hard to undo.
- You're never sent what people say, only the action and its blanks.

## 5. Check it

Leaf skips what it doesn't understand, which means a typo just disappears. The checker reads your cards exactly as Leaf does, and says so instead:

```bash
bun tools/check-cards.ts http://localhost:18081   # every card, with every question Leaf asks
bun tools/check-cards.ts card.xml                 # one answer, from a file
LEAF_KEY=leaf1_… bun tools/check-cards.ts https://…   # with an access key
```

```
http://localhost:18081/water
  ! line 3: “tone” can’t be “purple”: use normal, muted, accent, good, warning, bad
  ! line 3: <button> is left out: it needs a label inside or an icon, and something to do: action, open, fullscreen, copy or share
  ! line 4: There’s no icon called “unicorn”, so it’s drawn as a globe
```

`✗` is a mistake that fails the whole answer, and `!` is something Leaf ignores. It never taps anything. It needs a copy of this repo and [bun](https://bun.sh), after `bun install`.

### If an AI agent is making your card

Point it at [the page for AI agents](https://harshpatel0.github.io/leaf/cardkit/ai.md), or give it this file and the kit for your language, and ask it to run the checker until it says "All good." These are the rules that matter most:

1. Use a kit. Never build the XML by joining strings.
2. Use only the parts, names and icons listed here. There are no colours, sizes, HTML or scripts.
3. After a tap, do it and return the whole card as it is now.
4. Fill in `collapsed`, `expanded`, `pinned` and `summary`. Keep `collapsed` to about two lines.
5. Never put a password or key in a card, its `state` or its settings. For a private web card, use [access keys](#access-keys).
6. Say what the card keeps, and erase it when asked ([stored data](#stored-data)).

## 6. When something's wrong

| What you see | What it means |
|---|---|
| "Couldn't reach the server" | The phone can't get to it. Check that it listens on `0.0.0.0`, that the firewall lets the port through, and that the phone's browser gets something from the address (an error page is fine) |
| "That's an http address…" | Switch on Allow http |
| A message with a line number | Your XML has a mistake there, often an unescaped `&` |
| "The server answered with an error (404)" | The card's address is missing: your source's address plus `/` and the `kind` |
| A part doesn't show | [The checker](#5-check-it) says why. |
| Your app isn't in App cards | The provider isn't `exported`, or the action isn't exactly `com.harshpatel.leaf.action.CARDS` |
| "… didn't answer" | `call` threw an error or returned null. Look in Logcat |
| "This card is made for CardKit …" | The Leaf on your phone is older than your kit. Update Leaf, tap Use it anyway, or [say your card needs less](#cardkit-versions) |
| "This page isn't there any more" | Your page function returned nothing for that name |
| "The server doesn't take this access key" | It isn't in your server's list, or it was cut short when it was copied |
| "…turned that down as too old" | The phone's clock and the server's are more than 5 minutes apart |
| At a Glance or phrases don't show up | Leaf rereads a server's list of cards once a day. Tap refresh next to it in Remote cards, or reopen App cards |

For web cards, switch on the connection log in Settings → Backup & advanced. It lists every request Leaf makes and how it went.
