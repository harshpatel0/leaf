# External cards

**Status: agreed 2026-12-25. Step 1 (section 9: remote cards, over `https` and local `http`) is written but not yet tried on a phone. Access keys and app cards are not built.** To try it: `tools/remote-cards/server.ts`.

Cards on Root whose content comes from outside Leaf. The outside describes the card in JSON; Leaf draws it with its own parts and styles.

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
4. **One format, two ways to carry it.** The JSON is the same for servers and apps.

## 1. The three requests

Every request is a JSON object with `ask`:

| `ask` | When | Answer |
|---|---|---|
| `describe` | Adding the source, and at most once a day after that | A **description** of every card it offers |
| `render` | The card is shown, its view or settings changed, or a refresh is due | A **card** |
| `event` | Someone used a part that has an `action` | A **card**, already updated |

### Request

```json
{
  "version": 1,
  "ask": "event",
  "card": "k3v9x2",
  "kind": "parcels",
  "view": "expanded",
  "width": "full",
  "locale": "en-AU",
  "timeZone": "Australia/Perth",
  "settings": { "postcode": "6000", "showDelivered": false },
  "state": "tab=incoming",
  "event": { "id": "e-81f2", "action": "open-parcel", "value": "12", "inputs": { "note": "Leave at door" } }
}
```

| Field | Meaning |
|---|---|
| `version` | The format version Leaf speaks |
| `card` | A random id for this one card. Never a device or user id, and different for every card |
| `kind` | Which of the source's cards this is |
| `view` | `collapsed`, `expanded` or `fullscreen` |
| `width` | `full` or `half` (about 150 to 190 dp: one idea, big numbers) |
| `settings` | Current values of the fields the source defined |
| `state` | The `state` from the last answer, unchanged; null the first time |
| `event` | Only with `ask: "event"` |

`describe` sends only `version`, `ask` and `locale`.

There is no `settings` view: Leaf draws settings itself from the fields in section 4, and asks for a new `render` when they close.

### Description

```json
{
  "version": 1,
  "name": "Home server",
  "cards": [
    {
      "kind": "parcels",
      "title": "Parcels",
      "icon": "package",
      "about": "What's on its way, from your home server.",
      "half": true,
      "settings": [
        { "key": "postcode", "type": "text", "label": "Postcode", "default": "" },
        { "key": "showDelivered", "type": "switch", "label": "Show delivered", "default": false }
      ]
    },
    { "kind": "disks", "title": "Disk space", "icon": "hard-drive" }
  ]
}
```

Servers and apps answer the same way, with one card or several (at most 20). `name` is the source's own name. Each card needs only `kind` and `title`; `kind` never changes once published, because saved cards point at it. `icon` is a name from Leaf's icon list; an unknown name gets the default. `half` says whether the card can be half width. Every card can be full screen.

If a later description no longer lists a `kind`, its cards say so and offer to remove themselves.

### Card

```json
{
  "version": 1,
  "status": "ok",
  "title": "Parcels",
  "summary": "1 arriving today",
  "state": "tab=incoming",
  "refreshAfter": 900,
  "message": null,
  "body": { "type": "column", "children": [] }
}
```

| Field | Meaning |
|---|---|
| `status` | `ok`; `needs_setup` (Leaf adds a button to the card's settings); `error` (show `message`, keep the last good body) |
| `title` | Optional. A title the user typed always wins |
| `summary` | One line for the pinned strip on Tiles |
| `state` | Optional text Leaf hands back next time: which tab, which page. Not for secrets |
| `refreshAfter` | Seconds until Leaf may ask again. Without it, Leaf asks only when Root is next shown (at most once a minute), and by the refresh button |
| `message` | Optional short toast, such as "Marked as collected" |
| `body` | One part (section 2) |

## 2. Parts

Any part can have `id` (keeps its place and typed text between answers) and `hidden`. An unknown part is skipped; if it has a `fallback` part, that is drawn instead.

| `type` | Fields | Notes |
|---|---|---|
| `column` | `children`, `gap`, `align` | Top to bottom |
| `row` | `children`, `gap`, `align`, `wrap` | A child with `"grow": true` takes the spare room |
| `text` | `text`, `style`, `tone`, `lines` | Plain text; no markup |
| `icon` | `name`, `size`, `tone` | From Leaf's icon list |
| `image` | `src`, `srcDark`, `alt`, `shape`, `ratio` | Rules in section 6. `alt` required |
| `list` | `items` | Each: `title`, `detail`, `trailing`, `icon`, `action`, `value` |
| `button` | `text`, `icon`, `kind`, `action`, `value`, `confirm` | `kind`: `main`, `plain`, `danger`. `confirm`: a question Leaf asks first |
| `link` | `text`, `url` | Rules in section 6 |
| `input` | `id`, `label`, `placeholder`, `value`, `keyboard`, `action` | `id` required. Typed text stays in Leaf until an `action` is sent, and goes back to `value` once one works. `keyboard`: `text`, `number`, `email`, `url`. No password type |
| `switch` | `label`, `on`, `action` | Sends `value: true` or `false` |
| `progress` | `value` 0 to 1, `tone` | Leaf animates between values |
| `time` | `at` (epoch ms), `show`, `style` | `show`: `countdown`, `ago`, `clock`. Leaf does the ticking |
| `divider` | | |

Named values:

- `style`: `big`, `title`, `body` (default), `small`
- `tone`: `normal` (default), `muted`, `accent`, `good`, `warning`, `bad`
- `gap`: `none`, `small` (default), `medium`, `large`
- `align`: `start` (default), `centre`, `end`, `spread` (rows only)
- icon `size`: `small`, `medium` (default), `large`
- image `shape`: `card` (default), `round`, `plain`
- icons: the names in `src/external/icons.ts`

An unknown value falls back to its default. Charts and maps are left out of version 1.

### Example body

```json
{
  "type": "column",
  "children": [
    { "type": "row", "align": "spread", "children": [
      { "type": "text", "text": "Arriving today", "style": "big", "grow": true },
      { "type": "time", "at": 1798182000000, "show": "countdown" }
    ]},
    { "type": "progress", "value": 0.8, "tone": "accent" },
    { "type": "button", "text": "Collected", "action": "collected", "value": "12", "confirm": "Mark it as collected?" }
  ]
}
```

## 3. Events

- An `action` is a name the source made up. Leaf only sends it back to the same source; it never means anything to Leaf. There is no way for a source to open an app, change a setting or run a Leaf command.
- `value` is what the part carried (or the switch's new value). `inputs` holds the typed text of every `input` in the card, by `id`.
- Each event has a random `event.id`. Leaf never retries one by itself. If someone taps Try again, it goes with the **same** id, so the source can ignore a repeat.
- While an event is in flight its part shows a spinner and the card's other actions wait. An older `render` answer that arrives after a newer event's is dropped.
- Leaf handles expand, collapse, full screen, scrolling and typing itself, with no event. A changed view does cause a `render`.

## 4. Settings fields

| `type` | Extra fields | Value |
|---|---|---|
| `switch` | | true / false |
| `text` | `placeholder`, `keyboard` | text |
| `number` | `min`, `max`, `step` | number |
| `choice` | `options`: `[{ "value", "label" }]` | one `value` |

All have `key`, `label`, `default` and an optional `help` line. Leaf draws them in the card's own settings, below the ones every card has, and saves the values with the card. If a new description drops a field, its value is no longer sent; if a saved value no longer fits, the default is used.

There is deliberately no secret field. A server that needs a key uses the access key in section 5.

## 5. Adding cards

Adding makes a card available in Add widget. Putting it on Root is a separate step, so it can leave Root without being set up again.

### Remote cards

1. **Settings → Backup & advanced → Remote cards.** Off by default. Turning it on shows the risks once:

   > **Remote cards come from a server, not from Leaf**
   > Anyone can run one, and Leaf can't check what it shows. The server sees your internet address, when you use the card, and what you tap, type and set on it. Never type a password into a remote card. Only add addresses you trust.
   > **Cancel** / **Turn on**

2. **Settings → Cards & data → Remote cards** appears. Paste the URL under Add a remote card.
3. Leaf asks for `describe` and lists the cards the server offers, all ticked, each with its title filled in. Titles can be changed, and each card can be previewed (a `render`).
4. **Add.** The ticked cards are in Add widget. The others can be switched on later in the same place, without the URL.

- If the server answers 401, Leaf shows an **Access key** field and tries again. The key is sent as `Authorization: Bearer …`. (Step 2. Until then Leaf says it can't send one.)
- If there is no answer, or it isn't a Leaf card, Leaf says which, and nothing is added.
- The server's host name always shows in small text on the card, its settings, its preview and in full screen. A source can't change or hide it.
- **Allow http** is a second switch under Remote cards, off by default, with its own warning. With it off, cards from an `http` server stay on Root, say why, and ask for nothing.
- Turning Remote cards off stops every request and hides the cards. They come back, with their settings, when it is turned on again.
- One access key covers every card from that URL.
- Removing a server in Settings removes all its cards from Root and deletes its access key.

### App cards

1. An app declares its cards (section 7). It appears under **Settings → Cards → External cards**, switched off. It can't announce itself or switch itself on.
2. Switching it on asks once per app:

   > **Do you trust Parcels?**
   > It decides what this card shows, and it can see what you tap, type and set on it. It can't see anything else in Leaf.
   > **Not now** / **Trust Parcels**

3. Its cards can then be switched on one by one.

- Until it is trusted, Leaf reads only the app's name, icon and card names from Android, and never starts it.
- Leaf remembers the app's signing certificate. If it no longer matches, the app is switched off and Leaf asks again.
- The app's name and icon, as Android gives them, always show on the card.
- If the app is uninstalled, the card says so and offers to remove itself.

## 6. Limits and safety

First numbers, to adjust once there are real cards.

| Limit | Value |
|---|---|
| Answer size | 256 KB |
| Time to answer | 10 s for a server, 5 s for an app |
| Parts in a card | 200, nested at most 8 deep |
| One text | 2,000 characters |
| `state` | 4 KB |
| Shortest `refreshAfter` | 60 s for a server, 15 s for an app; anything shorter is raised to it |
| Images in a card | 20, at most 2 MB each |

An answer over a limit or that doesn't parse is a failed answer. It never crashes the card.

**When Leaf asks.** Only while the app is in front and Root is settled, or the card is full screen (`usePolledRefresh`). Never in the background, and never for a switched-off card. After failures in a row the wait doubles, up to an hour.

**When it fails.** Leaf keeps the last good card and adds "Updated 20 min ago", with a reason and Try again. The last good card is saved, so it shows at once on the next start.

**Addresses.** `https` anywhere. Plain `http` only with **Allow http** on, and only to your own network: private IPs (`10.*`, `172.16.*` to `172.31.*`, `192.168.*`), Tailscale (`100.64.*` to `100.127.*`, `*.ts.net`), `*.local` and bare names such as `homeserver`. Checked before every request (`address.ts`). An `http` card says so beside its host. An access key is never sent over plain `http`.

**Redirects.** Never followed, so nothing reaches a server that wasn't added. One counts as a failure, and Leaf shows the new address so it can be added on purpose.

**Images.** From a server: the same host as the card's URL (a path on its own will do), as PNG, JPEG, WebP or GIF. Leaf fetches them itself, because the image loader follows redirects and has no size limit. From an app: the app's own `content://` authority. Never `file://` or another app's. No access key is sent with image requests, so a private image needs its own unguessable URL.

**Links.** `https` only. Leaf shows the full host and asks before opening the browser. No `intent:`, `tel:` or app links.

**Never sent.** Location, installed apps, usage, notifications, other cards, any Leaf setting, or anything that identifies the phone. The one exception is what every connection reveals: a server sees the internet address.

**Leaf Assistant.** It can open an external card by name. It doesn't read the contents or send events: text from a source must not be able to steer it.

**Backups.** The URL, title and settings go in a backup; the last answer doesn't. Access keys and app trust don't: a restored phone asks for both again.

## 7. How requests are carried

### Servers

One URL per server, for all its cards; `kind` says which one is meant. Every request is a `POST` with `Content-Type: application/json`. The answer is `200` with JSON. `401` means an access key is needed or wrong; `429` and `503` are respected, with `Retry-After`; anything else is a failure.

A whole server can be this small (Bun). It answers all three requests:

```ts
Bun.serve({
  port: 18080,
  async fetch(request) {
    const { ask } = await request.json();
    if (ask === 'describe') return Response.json({ version: 1, name: 'My server', cards: [{ kind: 'hello', title: 'Hello', icon: 'smile' }] });
    return Response.json({
      version: 1,
      status: 'ok',
      summary: 'Hello from my server',
      body: { type: 'text', text: 'Hello from my server', style: 'big' },
    });
  },
});
```

### Apps

An exported content provider, the way TransTrack already shares its feed:

```xml
<provider android:name=".LeafCards" android:authorities="com.example.parcels.leafcards" android:exported="true">
  <intent-filter><action android:name="com.harshpatel.leaf.action.CARDS" /></intent-filter>
  <meta-data android:name="com.harshpatel.leaf.cards" android:resource="@xml/leaf_cards" />
</provider>
```

- `leaf_cards` lists each card's `kind`, name and icon, so Leaf can list them without starting the app.
- Leaf calls `call("leaf", kind, extras)` with the request as text in `extras["json"]`, and reads the answer from `json` in the returned bundle.
- The app calls `notifyChange` on `content://<authority>/<kind>` when it has something new. Leaf then asks again, within the limits above.
- An app that wants to answer only Leaf checks the caller's package and signature itself.

## 8. Versions

Within a version, fields, parts and values are only ever added. Unknown ones are ignored, so an older Leaf shows a newer card as well as it can. A source never answers with a higher `version` than it was asked in. If it does, Leaf says "This card needs a newer Leaf."

## 9. Fitting it into Leaf

- A `WidgetType` for each source: `remote` now, another for apps, so each can be switched off on its own. The card's data holds the server, kind and settings. `registry.ts` stays a fixed list; Add widget adds one entry for each card that is set up.
- The last answer and its `state` are saved apart from the card (`answers.ts`), because Leaf Assistant searches card data.
- A new persisted store holds the servers, the cards switched on from each, and trusted apps.
- `src/external/`: `format.ts` (types and the parser every answer goes through; no imports, like `transtrack/feed.ts`), `ask.ts` (requests within the limits), `answers.ts` (what was last said, and when to ask again), `store.ts` (servers), `Parts.tsx` (draws the parts). The card itself is `src/root/widgets/RemoteWidget.tsx`.
- Every request goes in the Connection log, without bodies or keys.
- `pruneRemovedCards.ts` must leave `external` cards alone when their source is only missing.

### Order of work

1. **Format and remote cards:** the parser, parts, settings fields, Advanced switches and add flow. `http` needs a new build, because release builds block it (`plugins/withHttp.js`).
2. **Access keys.** They need encrypted storage, so a new build: Leaf's normal storage is neither encrypted nor left out of backups.
3. **App cards:** a new native module, the trust flow, and a simple TransTrack card as the test. TransTrack's own card stays.

### Checked for step 1

Read in Expo 57's source, not yet seen on a phone: `expo/fetch` can refuse to follow a redirect, and gives an answer piece by piece, so one that is too big is stopped while it arrives. That is why `ask.ts` imports it by name.

## 10. Decisions

Agreed 2026-12-25.

1. **Leaf is free.** Advanced is for people who know what they're doing, not a paid tier.
2. **A URL can offer several cards**, the same as an app.
3. **Every app gets the trust question**, even one by Leaf's own developer.
