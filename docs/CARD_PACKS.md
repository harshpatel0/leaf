# Card packs

Cards kept on the phone, added from a file. A pack uses the same format as [cards from servers and apps](EXTERNAL_CARDS.md): the same parts, views, pages, settings, At a Glance and Leaf Assistant. Add one in **Settings → Cards & data → Card packs**.

## One file

One `<card>`, with a `title` and, if you like, an `icon`. Choose the file, or copy it and tap **Paste XML**.

```xml
<card version="3" title="Bin day" icon="calendar">
  <text>Bins go out Sunday night</text>
</card>
```

## A zip

```
metadata.json        who it is
cards.xml            the cards it has, as <cards> (EXTERNAL_CARDS.md section 1)
parcels.xml          one for each card, by its kind: <card>
parcels/pages/1.xml  its pages: <page>
parcels/ataglance.xml
parcels/assistant.xml
pictures/a.png       src="pictures/a.png"
pack.js              code, if any
```

Zip what's in the folder. A folder around it is fine too.

```json
{
  "name": "Parcels",
  "version": "1.0",
  "author": "Sam",
  "about": "One line about it.",
  "permissions": ["code", "internet"],
  "sites": ["api.example.com"]
}
```

Only `name` is required. A pack with the same name as one you have replaces it, and its cards stay on Root.

## Code

`pack.js` has one function. Leaf calls it with the address and the request a server would get (EXTERNAL_CARDS.md section 1), and it gives back the XML a server would.

```js
function answer(path, request) {
  // path: "parcels", "parcels/page", "parcels/ataglance"…
  if (request.event && request.event.action === 'seen') { /* … */ }
  return '<card version="3" summary="…"><state>…</state><text>…</text></card>';
}
```

- Return nothing to have the file for that address used instead.
- The list of cards is always `cards.xml`; code isn't asked for it.
- It's plain JavaScript. There's no `fetch`, no timers, no `await` and no modules.
- Nothing is kept between calls. What has to last goes in `<state>` (4 KB) or the card's settings.
- It has 2 seconds and 32 MB.

### Internet

With the `internet` permission, return what you want fetched. Leaf fetches it and calls `answer` again with the same request and `request.fetched`.

```js
function answer(path, request) {
  if (!request.fetched) return { fetch: ['https://api.example.com/today'] };
  const { status, body } = request.fetched[0]; // status 0: it couldn't be had
  return `<card version="3"><text>${status}</text></card>`;
}
```

An item of `fetch` can also be `{ url, method: 'POST', headers, body }`. `fetched` has everything so far, in order, as `{ url, status, body }`.

- `https` only, and only to `sites`: exact host names, no wildcards, no addresses on your own network.
- Redirects aren't followed.
- 5 fetches at once, 3 times over, 200 KB back and 16 KB sent each.
- Each one is in the Connection log.

## What you're allowing

Both are off until switched on, for each pack.

| | What it can do |
|---|---|
| Neither | Show what's in its files |
| **Run its code** | Work out what its cards show. It gets their settings, taps and typed text |
| **Use the internet** | Send any of that to its sites, which also see your internet address |

Code runs in Android's JavaScript sandbox ([androidx.javascriptengine](https://developer.android.com/develop/ui/views/layout/webapps/jsengine)): a separate process, handed only the script. It needs Android 8 and an up to date Android System WebView. `tools/card-packs/probe/` shows what it can reach on your phone.

Leaf can't tell whether a pack is honest. It can show false things, and a link can carry what you typed (Leaf shows the whole address before opening one). **Copy for an AI to check** copies the pack's files with a review prompt.

## Limits

10 MB and 200 files unzipped, 128 KB of code, 10 sites. The card limits are in EXTERNAL_CARDS.md section 8. File names are letters, digits, `-`, `_` and `.`.

## Backups

A backup has the pack's name and your cards' settings, not its files. Add the pack again after restoring.
