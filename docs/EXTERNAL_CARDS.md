# External cards

**Status: agreed 2026-12-25. Remote cards work, over `https` and local `http`. App cards, access keys, stored data and pages are written but not yet tried on a phone. This is CardKit 3 (section 10).** To try them: `tools/remote-cards/server.ts`, `tools/remote-cards/news.ts` and `tools/app-cards/`.

**Making a card? Start with [MAKING_CARDS.md](MAKING_CARDS.md), which has kits that write the XML for you.** This is the full reference.

Cards on Root whose content comes from outside Leaf. The outside describes the card in XML; Leaf draws it with its own parts and styles.

| Term | What it is |
|---|---|
| **External card** | Any card described from outside Leaf: a remote card or an app card |
| **Remote card** | Its source is a server, added by URL. Hidden until switched on under Advanced |
| **App card** | Its source is another app on the phone |
| **Source** | The server or app that answers for a card |

Principles:

1. **Data, never code.** No HTML, scripts or expressions.
2. **Stateless.** Every request carries everything needed to answer it. A source needn't remember who asked.
3. **Leaf owns the look.** Sources pick from named parts and styles, never colours, fonts, sizes or positions, so a card works in every theme, at half width and with large text.
4. **One format, two ways to carry it.** It is the same for servers and apps.
5. **XML for what a card looks like, JSON for what Leaf sends.** A layout is a tree, which XML reads well. A request is plain data.

## 1. Requests

A source has one address, and each of its cards has its own addresses below it. With `https://example.com/cards` added and a card whose `kind` is `parcels`:

| Address | `ask` | When | Answer |
|---|---|---|---|
| `/cards` | `describe` | Adding the source, and at most once a day after that | `<cards>`: every card it offers |
| `/cards/parcels` | `render` | The card is shown for the first time, its settings changed, or a refresh is due | `<card>`, with all its views |
| `/cards/parcels` | `event` | Someone used a part that has an `action` | `<card>`, already updated |
| `/cards/parcels/page` | `page` | One of its pages was opened, or a refresh of the one showing is due | `<page>` |
| `/cards/parcels/page` | `event` | Someone used a part on a page that has an `action` | `<page>`, already updated |
| `/cards/parcels/more` | `more` | The end of a list with `more` is near | `<more>`: the next items |
| `/cards/parcels/options` | `options` | A setting that asks for its choices is open (section 4) | `<options>` |
| `/cards/parcels/ataglance` | `ataglance` | Tiles is showing and a check is due | `<ataglance>`: what's worth a glance (section 5) |
| `/cards/parcels/ataglance` | `event` | Someone used an item's button | `<ataglance>`, already updated |
| `/cards/parcels/assistant` | `actions` | With each `describe` | `<assistant>`: the phrases it answers to (section 6) |
| `/cards/parcels/assistant` | `run` | One of them was said | `<reply>` |

All but the first two addresses are optional: Leaf uses them only for a card that says it has them, or has something that opens a page or goes on. Any query on the source's address is kept (`/cards?home=1` → `/cards/parcels?home=1`). Every request is a JSON object, every answer is XML.

### Request

```json
{
  "version": 1,
  "ask": "event",
  "card": "k3v9x2",
  "locale": "en-AU",
  "timeZone": "Australia/Perth",
  "settings": { "postcode": "6000", "showDelivered": false },
  "state": "tab=incoming",
  "event": { "id": "e-81f2", "action": "open-parcel", "value": "12", "inputs": { "note": "Leave at door" } }
}
```

| Field | Meaning |
|---|---|
| `version` | The CardKit this Leaf has (section 10) |
| `page` | The page that's asked for or was tapped, such as `story/12`. Only at `/page` and `/more` |
| `card` | A random id for this one card. Never a device or user id, and different for every card |
| `settings` | Current values of the fields the source defined |
| `state` | The `state` from the card's last answer, unchanged; null the first time |
| `event` | Only with `ask: "event"` |

`describe` and `actions` send only `version`, `ask` and `locale`.

The view isn't sent: one answer holds all of them, so opening or closing a card asks for nothing.

### Description

```xml
<cards version="1" name="Home server">
  <card kind="parcels" title="Parcels" icon="package" half="true" ataglance="true" assistant="true" about="What's on its way, from your home server.">
    <setting key="postcode" type="text" label="Postcode"/>
    <setting key="showDelivered" type="switch" label="Show delivered" default="false"/>
  </card>
  <card kind="disks" title="Disk space" icon="hard-drive"/>
</cards>
```

Servers and apps answer the same way, with one card or several (at most 20). `name` is the source's own name. Each card needs only `kind` and `title`; `kind` is part of the card's address, so it is letters, digits, `-` and `_` only; and it never changes once published, because saved cards point at it. `icon` is a name from Leaf's icon list; an unknown name gets the default. `half` says whether the card can be half width. `ataglance` and `assistant` say it has those addresses. Every card can be full screen.

If a later description no longer lists a `kind`, its cards say so and offer to remove themselves.

### Card

```xml
<card version="1" summary="1 arriving today" refreshAfter="900">
  <state>tab=incoming</state>
  <half>
    <text style="big">1 today</text>
  </half>
  <collapsed>
    <text>1 arriving today</text>
  </collapsed>
  <expanded>
    <row align="spread">
      <text style="big" grow="true">Arriving today</text>
      <time at="1798182000000" show="countdown"/>
    </row>
    <progress value="0.8"/>
    <button action="collected" value="12" confirm="Mark it as collected?">Collected</button>
  </expanded>
</card>
```

| On `<card>` | Meaning |
|---|---|
| `version` | Required |
| `status` | `ok` (default); `needs_setup` (Leaf adds a button to the card's settings); `error` (show `message`, keep the last good card) |
| `title` | Optional. A title the user typed always wins |
| `summary` | One line for the pin, when there is no `<pinned>` |
| `refreshAfter` | Seconds until Leaf may ask again. Without it, Leaf asks only when Root is next shown (at most once a minute), and by the refresh button |
| `message` | Optional short toast after a tap, such as "Marked as collected" |

`<state>` is optional text Leaf hands back next time: which tab, which page. Not for secrets.

### Views

| Element | When it's shown | If it's missing, the first of these there is |
|---|---|---|
| `<collapsed>` | The card is folded | expanded, fullscreen, half |
| `<half>` | Folded, and half a Root row wide (about 150 to 190 dp: one idea, big numbers) | collapsed, expanded, fullscreen |
| `<expanded>` | The card is open, at either width | fullscreen, collapsed, half |
| `<fullscreen>` | It has the whole screen | expanded, collapsed, half |

- A view holds parts, drawn top to bottom.
- An empty view (`<collapsed/>`) means just the title.
- Parts straight inside `<card>`, with no views, are used for every view.
- An `input` with the same `id` in two views keeps what's been typed as the card opens.

### Pages

Anything that can be tapped can have `open` instead of an `action`: the name of one of the card's pages. A name is letters, digits, `-` and `_`, then a `/` and anything at all if there are several of them (`story/12`).

```xml
<page version="3" title="Example Books" refreshAfter="900">
  <text style="big">Parcel 12</text>
  <text>Left <b>at the door</b>. <a url="https://example.com/12">Track it</a></text>
  <button action="delete" kind="danger">Delete</button>
</page>
```

- Leaf keeps the trail of open pages, up to 20, and forgets it on a restart. Going back asks for nothing.
- A page has one look for every view. `title` goes next to Back. It can have `status`, `message` and `refreshAfter` like a card, and its `<state>` replaces the card's.
- `fullscreen="true"` with an `open`, or alone, gives the card the whole screen. Closing it returns to where it was opened from. Folded and half-width cards show their own look and always open pages full screen.
- `<card>` can have up to 10 `<page name="…">`s inside it. Those open at once, and are saved with the card.
- After an `event`, `go` on the answer says where to go next: `back`, `start` or a page. It's ignored in any other answer, or if the person has already moved on.
- After an event, the card's other pages are asked for again when they're next shown.
- For a page that's gone, answer with `status="error"` and a `message`.

### Lists that go on

A `<list>` with an `id` and a `more` isn't finished. `more` is any text that says where to go on from. Leaf sends it as `from`, with the list's `id` as `list`:

```xml
<more version="3" next="40"><item open="story/31">Another headline</item></more>
```

`next` is the following `more`; without it, that was the end. A list can grow to 500 items. If a tap or a refresh changes where the list ends, Leaf asks for what had been loaded again, up to 5 times over, and swaps it in at once.

### Pinned to Tiles

```xml
<pinned>
  <text>1 arriving today</text>
  <time at="1798182000000" show="countdown" tone="accent"/>
  <button icon="check" action="collected">Collected</button>
  <progress value="0.8"/>
</pinned>
```

A pin is always one row: the card's icon and title, then what's in `<pinned>`, cut off if it's too long. It takes `text`, `icon`, `time`, one `button` with an `icon` (only the icon shows) and one `progress`, which is drawn along the bottom edge. At most 5 parts besides the button and the bar; anything else is left out. Without `<pinned>`, the pin shows `summary`. A pin never borrows a view, and views never borrow the pin.

A pinned card is also asked for while Tiles is showing, by the same rules as on Root.

### XML rules

- UTF-8. Numbers and `true`/`false` are written plainly in attributes. Anything unreadable counts as missing.
- `&` and `<` in text have to be `&amp;` and `&lt;`. Build it with something that escapes for you (the example server has a few lines that do), never by gluing strings together.
- Text laid out over several lines is one line; `&#10;` makes a real line break.
- No DOCTYPE, custom entities or other declarations: an answer with one is refused.
- A mistake fails the whole answer, and Leaf says what and on which line.

## 2. Parts

Each part is an element, and its fields are attributes unless it says content. Any part can have `id` (keeps its place and typed text between answers), `hidden` and, in a row, `grow` (takes the spare room). An unknown part is skipped; if it has a `<fallback>` inside, the parts in that are drawn instead.

| Element | Fields | Notes |
|---|---|---|
| `column` | content: parts; `gap`, `align`, `action`, `value` | Top to bottom. With an `action` or `open`, all of it is a button |
| `row` | content: parts; `gap`, `align`, `wrap`, `scroll`, `size`, `action`, `value` | Side by side. With `scroll`, swiped along; `size` is then the width of the boxes, columns, grids, charts and pictures in it |
| `grid` | content: parts; `columns` 1 to 4 (default 2), `gap` | Even columns, filled left to right |
| `box` | content: parts; `tone`, `action`, `value` | A tinted box |
| `text` | content: the text; `style`, `tone`, `lines`, `bold`, `strike`, `align` | Can have `<b>`, `<i>`, `<s>`, `<code>` and `<a url>` or `<a open>` in it. `align`: `start`, `centre`, `end` |
| `badge` | content: up to 40 characters; `tone` | A small outlined label |
| `stat` | `label`, `value`, `change`, `icon`, `tone` | A number that matters. `tone` colours `change` |
| `icon` | `name`, `size`, `tone` | From Leaf's icon list |
| `image` | `src`, `srcDark`, `alt`, `caption`, `shape`, `ratio`, `action`, `value` | Rules in section 8. `alt` required |
| `list` | content: `<item>`s; `look`, `id`, `more` | `look`: `plain`, or `stories` (like headlines, with `trailing` under the title and a bigger picture). Each item: content is its title; `detail`, `trailing`, `icon`, `image` (small, in place of the icon), `checked` (a tick box; ticked items are crossed out), `progress`, `badge`, `tone`, `action`, `value` |
| `button` | content: its label; `icon`, `kind`, `action`, `value`, `confirm`, `copy`, `share` | `copy` and `share`: text that Leaf copies or shares by itself. What was copied is shown. `kind`: `main`, `plain`, `danger`. `confirm`: a question Leaf asks first |
| `link` | content: its label; `url` | Rules in section 8 |
| `input` | `id`, `label`, `placeholder`, `value`, `keyboard`, `lines` 1 to 8, `paste`, `action` | `id` required. `paste` adds a button that puts what's been copied in the field; it isn't sent until the person sends it. With more than one line, Enter makes a new line, so a button has to send it. Typed text stays in Leaf until an `action` is sent, and goes back to `value` once one works. `keyboard`: `text`, `number`, `email`, `url`. No password type |
| `switch` | content: its label; `on`, `action` | Sends `value: true` or `false` |
| `choice` | content: up to 12 `<option value>`s; `label`, `value`, `scroll`, `action` | One of a few, or tabs. Sends the option's `value` |
| `slider` | content: its label; `value`, `min` (0), `max` (100), `step` (1), `unit`, `action` | Sends the number once, when let go |
| `stepper` | content: its label; `value`, `min` (0), `max`, `step` (1), `unit`, `action` | − and +. Quick taps are sent as one number |
| `progress` | `value` 0 to 1, `tone` | Leaf animates between values |
| `ring` | content: a few words for the middle; `value` 0 to 1, `label`, `size`, `tone` | |
| `chart` | `type` (`line`, `bars`), `values`, `labels`, `min`, `max`, `size`, `tone`, `alt` | `values` and `labels` have commas between them, one label for each value. A value that isn't a number leaves the chart out. Bars always start at zero |
| `time` | `at` (epoch ms), `show`, `style` | `show`: `countdown`, `ago`, `clock`. Leaf does the ticking |
| `divider` | | |

Named values:

- `style`: `big`, `title`, `body` (default), `small`, `mono`, `quote`
- `tone`: `normal` (default), `muted`, `accent`, `good`, `warning`, `bad`
- `gap`: `none`, `small` (default), `medium`, `large`
- `align`: `start` (default), `centre`, `end`, `spread` (rows only)
- icon, ring, chart and scrolling row `size`: `small`, `medium` (default), `large`
- image `shape`: `card` (default), `round`, `plain`
- icons: the names in `src/external/iconList.ts`

Rows, columns, boxes, images, items and buttons can all have `open` and `fullscreen` (section 1).

An unknown value falls back to its default. Maps, custom colours and fonts, HTML and video are left out. `tools/check-cards.ts` reports everything Leaf ignores.

## 3. Events

- An `action` is a name the source made up. Leaf only sends it back to the same source; it never means anything to Leaf. There is no way for a source to open an app, change a setting or run a Leaf command.
- `value` is what the part carried (or the switch's new value). `inputs` holds the typed text of every `input` in the view it was tapped in, by `id`.
- Each event has a random `event.id`. Leaf never retries one by itself. If someone taps Try again, it goes with the **same** id, so the source can ignore a repeat.
- While an event is in flight its part shows a spinner and the card's other actions wait. An older `render` answer that arrives after a newer event's is dropped.
- Leaf handles expand, collapse, full screen, scrolling and typing itself, with no event.

## 4. Settings fields

| `type` | Extra fields | Value |
|---|---|---|
| `switch` | | true / false |
| `text` | `placeholder`, `keyboard` | text |
| `number` | `min`, `max`, `step`, `unit` (shown after it) | number |
| `choice` | options | one `value` |
| `many` | options | a list of values, in the order they were picked |
| `list` | options, `typed`, `max` (60 at most) | a list of values, in the order the person put them |
| `time` | | `"07:30"`, or empty |
| `date` | | `"2026-12-25"`, or empty |
| `section` | | none: a heading |
| `note` | | none: a line of words, the `label` |
| `button` | `action` and `value`, or `open`; `button` (what's on it), `confirm`, `danger` | none |

All have a `label`. All but the last three have a `key` of their own and a `default`, and any can have a `help` line. Leaf draws them in the card's own settings, below the ones every card has, and saves the values with the card. If a new description drops a field, its value is no longer sent; if a saved value no longer fits, the default is used.

**Options** are `<option value="…" detail="…" icon="…" image="…">Label</option>`; only `value` and the label are needed. In a `many` or `list`, the ones with `selected="true"` are the default. Up to 12 show as chips, and more as a list that opens. In a `list` they are suggestions to add, and `typed="true"` lets people add anything they type.

**Options from the source.** With `ask="true"` or `search="true"`, Leaf asks `/{kind}/options` while the setting is open: straight away for `ask`, and as someone types for `search`.

```json
{ "version": 3, "ask": "options", "card": "…", "settings": { "league": "afl" }, "state": null, "key": "team", "query": "" }
```

```xml
<options version="3" message="No teams by that name.">
  <option value="8" image="/logos/8.png" detail="Perth">Eagles</option>
</options>
```

`settings` is there so one can go by another (teams in the league that's chosen). `message` shows only when there are no options. Leaf remembers what a picked option was called, so the source needn't list it again. 60 options at most.

**`when`** shows a setting only while another one is on or isn't empty (`when="alerts"`), or has a value (`when="mode=train"`). A hidden setting keeps its value, and it's still sent.

**A `button`** is a tap like any other: its `action` is sent as an `event` and the card's new answer comes back, or `open` leaves the settings for one of the card's pages. `confirm` is a question to ask first.

**Changed from the card.** The answer to an `event`, a card's or a page's, can hold settings to save:

```xml
<card version="3">
  <setting key="league" value="nrl"/>
  <setting key="teams"><option value="8">Eagles</option><option value="3">Dockers</option></setting>
  …
</card>
```

For a `many` or `list` that's the whole list. Only the card's own settings can be changed, only to something they can be, and only in answer to a tap.

There is deliberately no secret field. A server that has to know who's asking gives out access keys (section 9).

## 5. At a Glance

A card with `ataglance="true"` can put lines in At a Glance on Tiles. They have their own address so that checking for one never means asking for the whole card.

```xml
<ataglance version="1" refreshAfter="600">
  <item id="p12" icon="package" title="Parcel at the door" at="1798182000000" button="Collected" action="collected" value="12">From Example Books</item>
</ataglance>
```

| On `<item>` | Meaning |
|---|---|
| `id`, `title` | Required |
| content | The line under the title |
| `icon` | From Leaf's icon list |
| `at` | When it happened or will (epoch ms), for its order |
| `open` | The card's page that tapping the item goes to |
| `until` | Gone by itself after this (epoch ms) |
| `button`, `action`, `value` | One button, sent as an `event` that also has the item's id in `event.item` |

- An empty `<ataglance version="1"/>` means there's nothing, which should be the usual answer. At most 5 items a card.
- Tapping an item goes to its card on Root. The host always shows after the text.
- `refreshAfter` is 900 if it's missing. `message` is a short toast after a button, as on a card.
- Swiped away, an item stays away until its title or text changes.
- Only for cards that are on Root, or pinned. Each card's settings has **Show in At a Glance**, and Settings → At a Glance switches off every remote card at once.
- If a server goes quiet, its last items stay for an hour after they were due again, and are never kept over a restart.

## 6. Leaf Assistant

A card with `assistant="true"` can list things to say to Leaf Assistant:

```xml
<assistant version="1">
  <action id="lights-on" label="Turn on the lights">
    <say>turn on the {room} lights</say>
    <say>lights on in the {room}</say>
  </action>
  <action id="unlock" label="Unlock the door" confirm="Unlock the front door?">
    <say>unlock the front door</say>
  </action>
</assistant>
```

- Phrases are matched on the phone. One needs at least two words of its own, and can have up to two `{blanks}` of up to 8 words each, not side by side. A phrase that doesn't fit is left out. At most 30 actions a card and 10 phrases an action.
- List the main ways to say it; Leaf tries the variations:

| Said | For `turn on the {room} lights` | What happens |
|---|---|---|
| The phrase | "Turn on the kitchen lights" | Runs |
| The same thing in other words: manners, small words (the, my, is), singular or plural, turn / switch / enable, "turn … on", show / display, close / shut, start / begin, raise / increase, lower / decrease | "Could you switch my kitchen light on, please" | Runs |
| Close: one typo (in a word of four letters or more) or extra word, or with no blanks one word missing (phrases with three or more telling words); or the same words in another order (phrases without blanks) | "Turn on the kitchen lihgts" | Asks "Did you mean…?" and waits for a tap |

- "Not", "off", "stop", "all", numbers and words like them are never skipped or guessed. A phrase with only one telling word besides its blanks (`say the {word}`) has to be said as it is.
- A close match is tried only when Leaf has no answer of its own.
- A blank is sent as it was said.
- Leaf's own typed commands (`convert`, `stock`…) and "search my cards" go first, then these phrases, then everything else the assistant knows.
- It runs when the question is sent, never while typing. With `confirm`, it asks that first and waits for a tap.
- The assistant says which host it will ask before it does, and that the reply is from there.

`run` sends the usual fields and these. The sentence itself is never sent, and a question that matches nothing sends nothing.

```json
{ "ask": "run", "id": "e-93c1", "action": "lights-on", "inputs": { "room": "kitchen" } }
```

The answer is what the assistant says, with up to 6 lines under it:

```xml
<reply version="1" say="The kitchen lights are on."><line>2 lamps</line></reply>
```

- Only for cards that are on Root, or pinned. Each card's settings lists its phrases, and has **Answer Leaf Assistant**.
- A reply is only shown (and read out, if that's on). It can't run anything else in Leaf.
- The assistant can also open a remote card by name. It never reads what's on one.

## 7. Adding cards

Adding makes a card available in Add widget. Putting it on Root is a separate step, so it can leave Root without being set up again.

### Remote cards

1. **Settings → Backup & advanced → Remote cards.** Off by default. Turning it on shows the risks once:

   > **Remote cards come from a server, not from Leaf**
   > Anyone can run one, and Leaf can't check what it shows. The server sees your internet address, when you use the card, and what you tap, type and set on it. Never type a password into a remote card. Only add addresses you trust.
   > **Cancel** / **Turn on**

2. **Settings → Cards & data → Remote cards** appears. Paste the URL under Add a remote card.
3. Leaf asks for `describe` and lists the cards the server offers, all ticked, each with its title filled in. Titles can be changed, and each card can be previewed (a `render`).
4. **Add.** The ticked cards are in Add widget. The others can be switched on later in the same place, without the URL.

- If the server answers 401, it needs an access key: Leaf asks for one before showing anything, and tries it before keeping it. A key can also come with the address, after a `#`: `192.168.1.20:18081#leaf1_sam_…`. That part is never sent.
- The key button next to a server adds, replaces or removes its key. A card that's turned away for want of a key has the same field on it.
- If there is no answer, or it isn't a Leaf card, Leaf says which, and nothing is added.
- The server's host name always shows in small text on the card, its settings, its preview and in full screen. A source can't change or hide it.
- **Allow http** is a second switch under Remote cards, off by default, with its own warning. With it off, cards from an `http` server stay on Root, say why, and ask for nothing.
- Turning Remote cards off stops every request and hides the cards. They come back, with their settings, when it is turned on again.
- One access key covers every card from that URL. Changing or removing it also forgets what those cards last showed.
- Removing a server in Settings removes all its cards from Root and deletes its access key.

### App cards

1. An app offers cards by having a provider for them (section 9). It turns up under **Settings → Cards & data → App cards**, switched off. It can't announce itself or switch itself on.
2. Switching it on asks once per app:

   > **Do you trust Parcels?**
   > It decides what its cards show, and it can see what you tap, type and set on them, and when you use them. It can't see anything else in Leaf.
   > **Not now** / **Trust Parcels**

3. Leaf then asks it which cards it has. All of them are in Add widget, and each can be switched off.

- Until it is trusted, Leaf reads only the app's name, icon and signing certificate from Android, and never starts it.
- Leaf remembers the certificate and checks it before every question. If the app is ever signed by someone else, it is switched off and Leaf asks again, saying why. (A key that was properly replaced, which Android can vouch for, is fine.)
- The app's name and icon, as Android gives them, always show on the card. The `name` in its answer is ignored.
- Switched off, its cards stay on Root and say so, and it is asked nothing.
- If the app is uninstalled, its cards say so, and it can be removed in App cards along with them.

## 8. Limits and safety

First numbers, to adjust once there are real cards.

| Limit | Value |
|---|---|
| Answer size | 256 KB |
| Time to answer | 10 s for a server, 5 s for an app |
| Parts in a view | 200, nested at most 8 deep |
| One text | 2,000 characters |
| Values in a chart | 200 |
| `state` | 4 KB |
| Shortest `refreshAfter` | 60 s; anything shorter is raised to it. An app can say when it has news instead (section 9) |
| Images in a view, counting those in lists | 40, at most 2 MB each |

An answer over a limit or that doesn't parse is a failed answer. It never crashes the card.

**When Leaf asks.** Only while the app is in front and Root is settled, the card is full screen, or Tiles is settled and the card is pinned there or has At a Glance items. Never in the background, and never for a switched-off card. After failures in a row the wait doubles, up to an hour, but opening Root tries again if the last try was over a minute ago.

**When it fails or is offline.** Leaf keeps the last good card, with a line under it ("Couldn't reach the server. This is from 20min ago.") and Try again. The last good card is saved, so it shows at once on the next start, offline or not. A tap that doesn't get through says so, and Try again sends it. A card that has never had an answer shows only its title, the reason and Try again.

**Addresses.** `https` anywhere. Plain `http` only with **Allow http** on, and only to your own network: private IPs (`10.*`, `172.16.*` to `172.31.*`, `192.168.*`), Tailscale (`100.64.*` to `100.127.*`, `*.ts.net`), `*.local` and bare names such as `homeserver`. Checked before every request (`address.ts`). An access key is never sent at all, over `http` or `https`.

**Redirects.** Never followed, so nothing reaches a server that wasn't added. One counts as a failure, and Leaf shows the new address so it can be added on purpose.

**Images.** From a server: the same host as the card's URL (a path on its own will do), as PNG, JPEG, WebP or GIF. Leaf fetches them itself, because the image loader follows redirects and has no size limit. From an app: a full `content://` address of one of the app's own providers. Leaf copies it, so it never hands another app's file to the image loader. Never `file://` or another app's. With an access key, a server's pictures are asked for as a sealed `picture` question instead (section 9).

**Links.** `https` only. Leaf shows the full host and asks before opening the browser. No `intent:`, `tel:` or app links.

**Never sent.** Location, installed apps, usage, notifications, other cards, any Leaf setting, or anything that identifies the phone. The one exception is what every connection reveals: a server sees the internet address.

**Leaf Assistant.** It never reads what's on an external card, so text from a source can't steer it. A source is asked something only when one of its own phrases is said (section 6).

**Backups.** The URL, title and settings go in a backup; the last answer doesn't, and answers from a server with an access key are never saved to storage at all, only kept until Leaf restarts (so is their `state`). Access keys and app trust don't: a restored phone asks for both again.

## 9. How requests are carried

### Servers

One URL per server; its cards' addresses follow from it (section 1). Every request is a `POST` with `Content-Type: application/json`. The answer is `200` with XML. `401` means an access key is needed or wrong, and `403` that it isn't for this card; `429` and `503` are respected, with `Retry-After`; anything else is a failure.

A whole server can be this small (Bun):

```ts
Bun.serve({
  port: 18080,
  async fetch(request) {
    if (new URL(request.url).pathname === '/') {
      return new Response('<cards version="1" name="My server"><card kind="hello" title="Hello" icon="smile"/></cards>');
    }
    return new Response('<card version="1" summary="Hello"><text style="big">Hello from my server</text></card>');
  },
});
```

### Access keys

A server can give each person a key, so it knows who's asking and nobody else can read or change what's said. The kits do all of this.

**The key** is `leaf1_<name>_<secret>`. The name is the server's own for that person (`a-z`, `0-9`, `-`, up to 32), and isn't secret. The secret is 32 random bytes in base64url, without padding. Never make one from a password, and don't use one key for two servers.

**A sealed question** goes to the same address as usual, with `Content-Type: application/leaf-sealed` and `Leaf-Key: <name>`. The body is

```
nonce (12 random bytes) | AES-256-GCM of the question | tag (16 bytes)
```

with the text `leaf1 request` as additional data. Inside is the usual JSON with two more fields: `to`, the address under the server's own (`water/ataglance`, or empty), and `time`, in milliseconds.

**The server** turns it down unless it opens, `to` is where it arrived, `time` is within 5 minutes of its own clock, and it hasn't seen that name and nonce in the last 10 minutes.

**A sealed answer** is the same shape, with a new nonce. Its additional data is `leaf1 answer ` followed by the question's 12 nonce bytes, so it only opens as the answer to that question.

| Status | Means |
|---|---|
| 401 | No key, a key that isn't known, or a question that doesn't open |
| 403 | The key is fine, but isn't for this card |
| 409 | Too old, already seen, or sent to another address |

- With a key saved, Leaf never asks that server anything unsealed, and never uses an unsealed answer.
- A key is for the whole server. One that gives out keys answers 401 to everything without one, `describe` included. Cards for anyone go on a server of their own.
- Pictures are asked for at the server's own address with `{"ask": "picture", "src": "/a.png"}`, and the answer is the file, sealed.
- **What it doesn't hide:** the addresses, the name in the key, and how big and how often. **What it can't do:** if a key is stolen, whoever recorded earlier traffic can read it. Over the internet, use `https` as well, which covers both.
- A server running as several processes has to share the list of seen nonces between them.

### Stored data

A card with `data="true"` says what it keeps, and Leaf lists it under Settings → Card data beside its own cards'. Leaf asks `/{kind}/data`, only while that's open:

```json
{ "version": 1, "locale": "en-AU", "ask": "data", "clear": [] }
```

```xml
<data version="1">
  <item id="glasses" title="Glasses of water" size="120">3 today, and the last 30 days</item>
  <item id="account" title="Signed in as Sam" clear="false"/>
</data>
```

- To clear, Leaf sends the ids in `clear`. Erase those for good, then answer with what's left. Asking twice does no harm.
- `clear="false"` is for something that can only be erased where the card comes from. `size` is in bytes. At most 30 items.
- It's about the card's kind, not one copy of it on Root, so it's there even when the card isn't.
- What Leaf itself keeps for the card (its settings and last answer) is listed and cleared separately.
- A card without `data` is shown as not saying what it keeps.

### Apps

An exported content provider with the `CARDS` action is all it takes:

```xml
<provider android:name=".LeafCards" android:authorities="com.example.parcels.leafcards" android:exported="true">
  <intent-filter><action android:name="com.harshpatel.leaf.action.CARDS" /></intent-filter>
</provider>
```

```java
@Override public Bundle call(String method, String path, Bundle extras) {
  if (!"leaf".equals(method)) return null;
  String request = extras.getString("json");
  Bundle answer = new Bundle();
  answer.putString("xml", cardFor(path, request));
  return answer;
}
```

- `path` is the address from section 1 without the source's own part: an empty string for `describe`, then `parcels`, `parcels/ataglance`, `parcels/assistant` and `parcels/data`. The request and the answer are the same text a server would get and give.
- Android starts the app to answer if it isn't running. `call` runs on a background thread. Leaf gives up on an answer after 5 seconds, and asks an app at most 4 things at once.
- When there's something new, call `getContentResolver().notifyChange(uri, null)` with `content://<authority>/parcels` (or `/parcels/ataglance`, `/parcels/assistant`, or `content://<authority>` for the list of cards). If the card can be seen, Leaf asks again straight away, or 10 seconds after its last answer if that's later. Otherwise it asks the next time the card is seen. An app that does this needs no `refreshAfter`. Don't call it just for being asked.
- Any app can call an exported provider. One that shows something private should check that `getCallingPackage()` is `com.harshpatel.leaf` and that its signature is Leaf's.
- `tools/app-cards/` is a small working app.

## 10. Versions

The format is **CardKit**, and its version is counted apart from Leaf's (`CARDKIT` in `format.ts`). It goes up whenever something is added that a card could need. Nothing is ever taken away.

| CardKit | Added |
|---|---|
| 1 | The first cards |
| 2 | Access keys, stored data |
| 3 | Pages, lists that go on, words picked out in text, scrolling rows, `look`, `copy`, `share`, `paste`, `caption`; settings `many`, `list`, `time`, `date`, `section`, `note` and `button`, `when`, options from the source, settings changed by a tap |

- `version` on `<cards>` is what a source's cards are made for. A `<card>` in it can have a `version` of its own. Every other answer has one too.
- **Leaf has the same or a newer one:** nothing to do.
- **Leaf has an older one:** the card is off, and says which it needs. **Use it anyway** warns that parts may be missing, look wrong or do nothing, then switches it on. That's remembered for that version of the card, and can be undone in its settings. If the card moves on to a newer one still, Leaf asks again.
- If an answer turns out to be for a newer version than `<cards>` said, the card goes off then.
- The question's `version` is what Leaf has, so a source can keep to it.

## 11. Fitting it into Leaf

- A `WidgetType` for each kind of source, `remote` and `app`, so each can be switched off on its own. The card's data holds the server, kind and settings. `registry.ts` stays a fixed list; Add widget adds one entry for each card that is set up.
- The last answer and its `state` are saved apart from the card (`answers.ts`), because Leaf Assistant searches card data.
- One persisted store holds the sources (servers and apps alike) and the cards switched on from each. An app is trusted on this phone only: a backup brings back its cards, not the trust.
- `src/external/`: `xml.ts` (a small strict XML reader), `format.ts` (types and the parser every answer goes through), `ask.ts` (requests within the limits), `answers.ts` (what was last said, and when to ask again, for cards and their pages), `places.ts` (which page you're on), `glance.ts` (At a Glance), `assistant.ts` and `phrases.ts` (Leaf Assistant), `store.ts` (servers and apps), `apps.ts` (trust, and news from apps), `Parts.tsx` and `Shapes.tsx` (draw the parts), `iconList.ts` and `icons.ts` (icon names, and the icons).
- `tools/card-kits/`: the kits that write the XML in Python, TypeScript and Kotlin. A new part or field goes in all three. `tools/check-cards.ts` runs `format.ts` with `withNotes`, so it can't disagree with Leaf. The card itself is `src/root/widgets/RemoteWidget.tsx`.
- Every request to a server goes in the Connection log, without bodies or keys.
- `pruneRemovedCards.ts` must leave `external` cards alone when their source is only missing.

### Order of work

1. **Format and remote cards:** the parser, parts, settings fields, Advanced switches and add flow. `http` needs a new build, because release builds block it (`plugins/withHttp.js`).
2. **Access keys:** `seal.ts` (the encryption, by `expo-crypto`) and `keys.ts` (kept by `expo-secure-store`, out of backups through `plugins/withoutKeysInBackup.js`).
3. **App cards:** a native module (`modules/appcards-module`) and the trust flow. Built before step 2. Tried with `tools/app-cards/`; TransTrack's own card stays.

### Checked for step 1

Read in Expo 57's source, not yet seen on a phone: `expo/fetch` can refuse to follow a redirect, and gives an answer piece by piece, so one that is too big is stopped while it arrives. That is why `ask.ts` imports it by name.

## 12. Decisions

Agreed 2026-12-25.

1. **Leaf is free.** Advanced is for people who know what they're doing, not a paid tier.
2. **A URL can offer several cards**, the same as an app.
3. **Every app gets the trust question**, even one by Leaf's own developer.
4. **Answers are XML, requests are JSON**, and one answer holds every view.
5. **Every card has its own addresses** under the source's: itself, `/ataglance`, `/assistant` and `/data`.
6. **An access key encrypts, and is never sent.** One key per person, so the server also knows who's asking.
7. **Leaf knows where you are, the source knows what's there.** The trail of pages is never sent or shared, only the page's name.
8. **A card for a newer CardKit is off until you say otherwise.** An older card is always fine.
9. **A card says what it keeps**, and can be told to erase it, like Leaf's own cards.
