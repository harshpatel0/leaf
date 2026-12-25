# Making cards for Leaf

You can put your own card on Leaf's Root page without changing Leaf. You describe the card in a little XML, and Leaf draws it. There are two ways to provide one:

| | **Web card** | **App card** |
|---|---|---|
| Comes from | A server, in any language | An Android app |
| Good for | Things that live elsewhere: a home server, a website, a script | Things your app already knows on the phone |
| You need | An address that answers `POST` with XML | One content provider |
| People add it by | Typing the address | Trusting your app, which shows up by itself |

**The card itself is the same either way.** Read [the card](#1-the-card), then either [web](#2-a-web-card) or [app](#3-an-app-card). At a Glance, Leaf Assistant and settings are [extras](#4-extras) you can add later.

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
| A bar | `<progress value="0.4"/>` |
| A time Leaf keeps ticking | `<time at="1798182000000" show="countdown"/>` (or `ago`, `clock`) |
| A list | `<list><item icon="check" detail="Yesterday" trailing="$4">Coffee</item></list>` |
| A picture | `<image src="/chart.png" alt="This week"/>` |
| A line between things | `<divider/>` |
| A button | `<button icon="plus" kind="main" action="drink">Add</button>` |
| A switch | `<switch on="true" action="lights">Lights</switch>` |
| Something to type in | `<input id="note" label="Note" action="save"/>` |
| A web link (`https` only) | `<link url="https://example.com">More</link>` |

- `style`: `big`, `title`, `body`, `small`
- `tone`: `normal`, `muted`, `accent`, `good`, `warning`, `bad`

You choose from names like these, never colours or sizes, so your card fits every Leaf theme.

<details>
<summary>Icon names</summary>

`activity` `alarm-clock` `alert` `archive` `arrow-down` `arrow-up` `battery` `bell` `book` `box` `calendar` `camera` `car` `chart` `check` `circle-check` `clock` `cloud` `coffee` `cpu` `credit-card` `database` `dollar` `door` `download` `droplet` `file` `film` `flag` `flame` `folder` `game` `gift` `globe` `hard-drive` `heart` `house` `image` `info` `key` `leaf` `lightbulb` `list` `lock` `lock-open` `mail` `map-pin` `message` `minus` `moon` `music` `package` `pause` `phone` `play` `plug` `plus` `power` `printer` `rain` `refresh` `router` `search` `send` `server` `settings` `shield` `shopping-cart` `smile` `star` `sun` `tag` `thermometer` `trash` `truck` `tv` `upload` `user` `users` `video` `warning` `wifi` `wifi-off` `wind` `wrench` `x` `zap`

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

- `value` is the button's own `value`, or a switch's new position. `inputs` has what was typed, by the input's `id`.
- **Try again sends the same `event.id`.** If counting something twice matters, remember the last id and ignore a repeat.
- `confirm="…"` on a button makes Leaf ask that question first.

### Remembering things

There are two ways. Keep them yourself, as the water card does, or put a little text in `<state>`: Leaf saves it with the card and sends it back as `state` every time. `state` suits which tab is open. It isn't for secrets.

### Mistakes to avoid

- **Escape what you put in.** `&` and `<` must be `&amp;` and `&lt;`, and quotes matter inside attributes. Use your language's escaping function on every value.
- **One mistake fails the whole answer.** Leaf then says what's wrong and on which line, and keeps showing the last good card.
- **`refreshAfter` is in seconds**, 60 at least. Without it, Leaf only asks when the card comes into view.

## 2. A web card

A whole server, in Python with nothing to install. Save it as `water.py`:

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

**1. Run it and check it answers:**

```bash
python3 water.py
curl -d '{"ask":"describe"}' http://localhost:18081/
curl -d '{"ask":"render"}' http://localhost:18081/water
```

`0.0.0.0` lets other devices on your network use it, which your phone needs. Anyone who can reach it can use it, so don't run it like this on a public network.

**2. Switch it on in Leaf.** Settings → Backup & advanced → **Remote cards**. For a plain `http` address like this one, also switch on **Allow http**.

**3. Add it.** Settings → Cards & data → Remote cards. Type your computer's address and port, such as `192.168.1.20:18081`, and tap Find. The eye shows a preview, and a mistake in your XML shows there too.

**4. Put it on Root** from Add widget.

### Putting it online

- **Use `https`.** Plain `http` only works on your home network and Tailscale: private addresses, `*.local`, `*.ts.net` and bare names.
- Your address can have a path. With `https://example.com/leaf`, the card is at `https://example.com/leaf/water`.
- **There's no login yet.** Leaf can't send a password or key, so anyone who finds the address can see the card and use its buttons. Keep anything private on your home network or Tailscale.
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

**2. Answer.** `path` is the address without your source's part: empty for the list of cards, then `water`. The JSON and XML are the same as a server's.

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

**3. Check it answers**, with the phone plugged in:

```bash
adb shell "content call --uri content://com.example.water.leafcards --method leaf --arg water --extra json:s:{}"
```

**4. Trust it in Leaf.** Settings → Cards & data → **App cards**. Your app is listed once it's installed. Switch it on, then put the card on Root from Add widget. Remote cards doesn't have to be on.

### Good to know

- **Say when something changes** with `notifyChange`, as `setGlasses` does. A card that's showing updates within about 10 seconds, so you don't need `refreshAfter`. Call it when your data changes, not every time you're asked.
- `call` runs on a background thread, so reading a database is fine. Leaf stops waiting after 5 seconds: answer with what you have, then `notifyChange` when the rest arrives.
- **Keep signing with the same key.** If the signature changes, Leaf switches your app off and asks for trust again. That includes moving from a debug to a release build.
- Your app's name and icon always show on the card, as Android gives them.
- A picture's `src` is a full `content://` address of a provider in your own app.
- **Any app can call an exported provider.** If your card shows something private, check who's asking first:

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

These work the same for web and app cards.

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

The types are `switch`, `text`, `number` and `choice`.

### At a Glance

Add `ataglance="true"` to the card in `<cards>`. While Tiles is showing, Leaf asks `/water/ataglance`:

```xml
<ataglance version="1" refreshAfter="1800">
  <item id="behind" icon="droplet" title="Time for some water" button="Had one" action="drink">3 of 8 so far</item>
</ataglance>
```

Most of the time there should be nothing worth interrupting for, so answer `<ataglance version="1"/>`. The button is sent to this same address as an `event`, and you answer with the new `<ataglance>`. Tapping the item opens the card.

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

## 5. When something's wrong

| What you see | What it means |
|---|---|
| "Couldn't reach the server" | The phone can't get to it. Check that it listens on `0.0.0.0`, that the firewall lets the port through, and that the phone's browser gets something from the address (an error page is fine) |
| "That's an http address…" | Switch on Allow http |
| A message with a line number | Your XML has a mistake there, often an unescaped `&` |
| "The server answered with an error (404)" | The card's address is missing: your source's address plus `/` and the `kind` |
| A part doesn't show | Its name is wrong, or it's missing something it needs, like `action` on a button or `id` on an input |
| Your app isn't in App cards | The provider isn't `exported`, or the action isn't exactly `com.harshpatel.leaf.action.CARDS` |
| "… didn't answer" | `call` threw an error or returned null. Look in Logcat |
| At a Glance or phrases don't show up | Leaf rereads a server's list of cards once a day. Tap refresh next to it in Remote cards, or reopen App cards |

For web cards, switch on the connection log in Settings → Backup & advanced. It lists every request Leaf makes and how it went.
