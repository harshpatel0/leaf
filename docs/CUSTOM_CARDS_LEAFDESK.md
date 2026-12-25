# Custom cards with LeafDesk

**Status: a plan. None of this is built.** It's the custom cards side of the story, written for the session that reconciles it with LeafDesk. LeafDesk's own docs, `LEAFDESK.md` and `LEAFDESK_PROTOCOL.md`, are on the `leafdesk` branch.

Checked against `leafdesk` at `cda38d2` and custom cards at 1.17.0 (`e13cf11`), which that branch already has. `src/external/` is the same on both.

Each part below is marked as **decided** (what was asked for) or **suggested** (a way to do it, open to change).

- [Where LeafDesk is](#where-leafdesk-is)
- [What was decided](#what-was-decided)
- [What this changes](#what-this-changes)
- [Leaf as a card server](#leaf-as-a-card-server)
- [Remote cards](#remote-cards)
- [App cards](#app-cards)
- [Settings, state and taps](#settings-state-and-taps)
- [Access keys on a computer](#access-keys-on-a-computer)
- [What has to be built](#what-has-to-be-built)
- [Still to decide](#still-to-decide)
- [How to check it](#how-to-check-it)

## Where LeafDesk is

As of `2c23f64` on the local `leafdesk` branch, 25 December 2026. Its own account is in `LEAFDESK_PROTOCOL.md`, under Cards from outside Leaf.

| Part | State |
|---|---|
| Built-in cards as data | As before. An unused XML version of three is on `leafdesk-builtin-xml` |
| Drawing custom cards with Leaf's own code | Working in a browser with a made-up phone |
| Asking the phone, by card id | Built (`src/desk/cards/external.ts`) |
| Asking servers directly, then through the phone, with the same event id | Built, and tried in the browser |
| Access keys on a computer | **Not built.** Decided since: see below. Until then, cards with a key go through the phone |
| Any of it on a real phone | Not tried. Android may pause JS timers in the background, so Leaf's own time limits may not run |

**It differs from this plan in one way.** After a direct tap, the computer sends the phone the new `state` and any changed settings, not the whole answer. The phone marks the card outdated and asks again (`adoptState`).

**Merging,** tried with this branch in a throwaway copy. It typechecks and the tests pass, apart from 8 that were skipped there for want of Python packages. `desktop/` wasn't checked.

- `src/external/images.ts` conflicts: keep `Kept`, `TRY_AGAIN_MS` and `load` from here, drop `openFolder` and `download`, and import `download` from `pictureFile.ts`.
- `docs/EXTERNAL_CARDS_CODE.md` conflicts under What must stay true: point 3 from here, point 4 from there.
- **Nothing will warn about this one:** add `image` to `DeskSource` (`src/desk/format.ts`) and to `sourceFor` (`src/desk/cards/external.ts`), or servers' own pictures won't show on LeafDesk.

## What was decided

Leaf also acts as a card server, with LeafDesk as the one asking.

| Card | Where LeafDesk gets it |
|---|---|
| Built in (`weather`, `notes`…) | From the phone, as **data**: its state, settings and everything else it needs. LeafDesk draws it with Leaf's own card code, as it does now |
| From a server (`remote`) | From the server's own address. If it needs an access key, LeafDesk gets that from Leaf. If it doesn't load, the phone asks for it instead and passes on the answer |
| From an app (`app`) | From the phone, like a built-in card, as only the phone can reach the app. What comes is the app's XML |

So there are two ways to draw a card: **data for built-in cards, XML for custom ones.** Built-in cards are never turned into XML.

## What this changes

These are written down as rules today, and this plan goes against them. Each needs settling, and its doc and code comments updating.

| Rule today | Where | With this plan |
|---|---|---|
| "The phone asks the source; the computer never does" | `LEAFDESK_PROTOCOL.md`, Joining up custom cards, step 3 | The computer asks servers first. The phone asks for apps, and when the computer can't get through |
| "**Never** anything from `keys.ts`" | The same, step 2 | A key can go to a paired computer, as [below](#access-keys-on-a-computer) |
| "LeafDesk makes no requests to the internet" | `LEAFDESK_PROTOCOL.md`, Permissions | True except for remote cards. Built-in cards still show what the phone fetched |
| "The phone fetches and forwards results" | `LEAFDESK.md`, section 5 | The same exception. That section already allows for fetching on the desktop later |
| Keys are never sent | `EXTERNAL_CARDS_CODE.md`, What must stay true, 7; also `CLAUDE.md` | Never sent, except to a computer you've paired and allowed |
| Every request goes through `ask.ts` | The same, 1 | On the phone, yes. The computer needs its own, with the same limits |
| Nothing is asked for in the background | The same, 4 | A card being looked at on a connected computer counts as being seen |

Something to fix whatever is decided: `LEAFDESK_PROTOCOL.md` still speaks of an `external-cards` branch. That's merged.

## Leaf as a card server

**Decided:** LeafDesk gets built-in cards by asking Leaf, and gets their state and settings too.

**Suggested:** use the same questions as [the card format](EXTERNAL_CARDS.md#1-requests), but inside LeafDesk's encrypted connection. Leaf shouldn't open an ordinary HTTP card server: that would be a second way in, with its own pairing and permissions to get right.

Most of it is there already under other names:

| A card server has | LeafDesk today |
|---|---|
| `describe`: which cards there are | `cards`, with `order` |
| `render`: the card | Each card in `changed`: its `data`, `extra`, title and summary |
| `settings` and `state` | Both are inside a built-in card's `data` |
| `event`: a tap | `edit` for a change to `data`, `act` for anything else |
| Saying there's news | The phone sends `cards` by itself |

### What a built-in card is sent as

**Decided:** its own data, through what LeafDesk already has. Nothing new is needed for the 21 types it draws today.

The others show only a title and summary: `calendar`, `transtrack`, `media`, `dictionary`, `screentime`, `pocket`, `messagereminders`, `gps` and `android`. To show more of one, give it a kind in `src/desk/cards/`, with `extra` for what it reads from the phone. They were left out because they need the phone itself or show other apps' content, so each is a choice about privacy too.

## Remote cards

**Decided:** the server's address first, and the phone when that doesn't load.

### What the phone sends

LeafDesk needs these for each source, which today it isn't sent:

- `url`, `name`, `image`, and the card's `CardInfo` (its settings fields, `kit`, and which addresses it has)
- whether it needs a key (`keyId`), and separately [the key](#access-keys-on-a-computer)
- whether the card may be used (`gap` from `sourceOf`), whether remote cards are on, and `allowHttp`

And for each card, its `RemoteCardData`: `kind`, `ref`, `settings`, `labels`. **Use the same `ref`,** or the server will see a different card. Its last `state` and answer come from `answerFor(cardId)`.

### Asking the server

**Suggested:** Rust makes the request and the window parses the answer.

- The window can't do it. Its content policy blocks other hosts, card servers don't send CORS headers, and a web page can't see where a redirect was going.
- The window can use `format.ts` as it is, since it needs nothing from React Native. Don't write a second parser.
- Rust has to keep every rule `ask.ts` does: POST only, no redirects, no cookies, 10 seconds, the size limits in `LIMITS`, plain `http` only to private addresses and only with `allowHttp`. `addressProblem` in `address.ts` has the rule for addresses.
- `nextAskAt` decides when to ask on the phone. Use the same rules, or two devices will ask a server far more often than one.
- Pictures follow the same path: from the server's own host only, sealed if there's a key.

### When to go through the phone

**Suggested:** only when the phone might do better.

| What happened | Then |
|---|---|
| Can't connect, no such host, timed out | Ask through the phone. It may be on Tailscale or the home network when the computer isn't |
| `409` with a key | Ask through the phone: the computer's clock may be wrong |
| `401` with a key | Get the key from Leaf again, once. Then show the error |
| `403`, `404`, a redirect, an answer that can't be read | Show the error. The phone would get the same |
| `429`, `503` | Wait as long as it says. Going through the phone would dodge the limit |

Remember which way worked, and try the server directly again now and then, or when the network changes. Otherwise every question waits 10 seconds first. Say on the card when it came through the phone.

**A tap that fails is sent through the phone with the same event id.** It may have reached the server the first time, and the id is how the kits know not to do it twice. Never make a new id for it.

### What the phone does with it

The computer names a **card** and which part of it to ask for (`page`, `more`, `options`…). It never sends an address, a key or a `kind`. The phone looks those up itself, so a computer can't use it to reach other things on your network. The phone also checks `gap`, permissions and limits as it would for its own question, then passes back the answer's XML.

LeafDesk's `ask` is answered in Kotlin (`DeskShare.kt`), but this has to go through `ask.ts`, so it needs a question that JS answers. `act` alone isn't enough: it only says whether something worked, and pages, longer lists and choices for settings all need an answer back.

## App cards

**Decided:** the same as built-in cards: the phone serves them.

- It's the phone's half of the fallback above, used every time. Build that once for both.
- Trust stays on the phone. An app that isn't trusted, or is signed by someone else now, isn't served.
- When an app says there's news (`markOutdated`), the phone should tell LeafDesk, as nothing else will.
- Pictures are `content://` addresses that mean nothing to a computer, so the phone has to send the bytes.
- An app may answer 4 questions at once and gets 5 seconds, shared between the phone and the computer.

## Settings, state and taps

Two devices can now talk to one server about the same card, so this is where things can go wrong.

**Suggested:** the phone keeps the only real copy of a card's settings, `labels` and `state`, as it does for built-in cards.

- **Settings changed on the computer** go to the phone as an `edit`, with LeafDesk's usual check for clashes. The phone puts them through `settingValue`. Today `edit` can change anything in `data`, so for these cards it must allow only `settings` and `labels`: not `server`, `kind` or `ref`.
- **After a tap answered directly,** the computer gives the phone the answer. The phone parses it itself, then does what it does after its own taps: keep the `state`, save any `<setting>`s, and mark the card's other pages outdated. Without this, the phone sends the server an old `state` next time.
- **A tap on each device at once:** both carry the state from before, and the last answer wins. That's what a server sees from two phones today, and LeafDesk's "What do you want to keep?" doesn't suit it.
- **Where you are** in a card's pages (`places.ts`) belongs to each device, like folding a card. `go` moves only the one that was tapped.
- **What's typed in a card** stays on the device it was typed on.

## Access keys on a computer

**Decided:** LeafDesk gets the key from the phone when a server needs one. Their connection is already encrypted, so the key is safe on the way.

What encryption on the way doesn't cover is the computer having the key afterwards:

1. **Leaf can't take it back.** Unpairing deletes it from a computer that's working properly, but not from one that was copied or tampered with. Only the server's owner can end a key.
2. **Leaf can't hold that computer to "can only look".** With the key it can ask the server for anything, taps included.
3. **The server can't tell them apart.** Both are the same person, by the same key.

**Suggested:**

- Its own permission for each computer, chosen when pairing like the others, and needing `edit` as well. Without it, cards with a key still work: they go through the phone, and the key stays there.
- Send a key only when it's asked for, for one source at a time, over the encrypted session. Never in `cards`, `hello` or `extra`.
- On the computer, keep it in the system keychain, as LeafDesk does its own keys, and use it only in Rust. The window never sees it: it hands over a question and gets back an answer.
- Delete it when the computer is unpaired, when the permission is switched off, and when the key or source is removed from Leaf. Say when unpairing that the server's owner can end the key for good.
- Leaf doesn't save answers from a server with a key, so LeafDesk shouldn't put them in its cache, even though that's encrypted.
- Sealing is AES-256-GCM, and [the reference](EXTERNAL_CARDS.md#access-keys) has the exact bytes. Once a key is saved nothing goes unsealed, whichever device asks.

A better way later might be a key of its own for each computer, made by the server's owner. It could be ended by itself, and the server could tell them apart. It needs nothing new in the format.

## What has to be built

**In Leaf** (`src/desk/`, with small changes in `src/external/`)

1. Kinds for `remote` and `app` in `src/desk/cards/`, sending their source and card information, with `edit` held to settings.
2. A question answered in JS that asks a card's source by card id and gives back XML, for apps and as the fallback. Pictures too.
3. A way to hand in the answer to a tap made on the computer. `askFor` does all of this in one go today, so the part after the answer arrives needs to be its own function.
4. A way to follow `answers.ts`, whose store isn't exported.
5. The permission for keys, its switch, and the question that sends one.

**In LeafDesk** (`desktop/`)

1. Requests to servers in Rust, with sealing and all the limits.
2. Direct first, then the phone.
3. A renderer in `DRAWN_BY` using `CardParts`. It leans on `answers.ts`, `places.ts` and `images.ts`, so check early what of that runs in the window as it is.
4. Keys in the keychain, and their deletion.

**Order suggested:** app cards and everything through the phone first. That shows every custom card, with no keys leaving the phone and no new way out of the computer. Then direct requests without keys, then keys.

## Still to decide

1. **Is the switch for keys on or off when you pair a computer?** That LeafDesk can get them is decided. Suggested: off, as for notifications and files.
2. **With the phone away,** a remote card could still load straight from its server. Should it? Refreshing seems fine. Taps go against "no edits while disconnected", and their `state` would reach the phone late. Suggested: refresh only.
3. **Which phone-only cards may be shown on a computer at all?** Some show other apps' content.
4. **Should direct requests appear in Leaf's Connection log?** It can't see them unless LeafDesk reports them.
5. **Does Card data (`/{kind}/data`) belong on the computer?** Suggested: no, leave erasing to the phone.
6. **At a Glance and Leaf Assistant** for these cards: nothing here covers them. LeafDesk's plan has the phone answer assistant questions, which would include these cards' phrases.

## How to check it

`bun run test` ([how](../tools/card-tests/README.md)) has a card in all three kits that uses nearly every part, and checks keys against each server kit. These would be worth adding:

- The Rust half of sealing, against the TypeScript kit, as `keys.test.ts` does for Leaf's.
- A tap whose answer was lost, sent again through the phone: done once.
- A computer that names a card it wasn't sent, or tries to change `server` or `ref`: refused.
- Without the keys permission, no message to the computer has a key in it.
- A server only the phone can reach still shows its card.
