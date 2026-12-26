# External cards: how Leaf does it

For someone changing Leaf itself. Making a card? Read [MAKING_CARDS.md](MAKING_CARDS.md). What's sent and answered, exactly: [EXTERNAL_CARDS.md](EXTERNAL_CARDS.md). The kits, examples and checker: [tools/card-kits/README.md](../tools/card-kits/README.md).

**External cards** are remote cards (from a server) and app cards (from another app on the phone). The two differ only in how a question is carried. A **source** is either one; in the code both are a `CardServer`, and an app's has `app` set and an address like `app://com.example.water`.

- [The idea in one minute](#the-idea-in-one-minute)
- [Files](#files)
- [A question, start to finish](#a-question-start-to-finish)
- [When a card is asked for](#when-a-card-is-asked-for)
- [Taps](#taps)
- [Pages](#pages)
- [Lists that go on](#lists-that-go-on)
- [Settings](#settings)
- [At a Glance](#at-a-glance)
- [Leaf Assistant](#leaf-assistant)
- [Access keys](#access-keys)
- [App cards](#app-cards)
- [Pictures](#pictures)
- [CardKit versions](#cardkit-versions)
- [What's saved, and where](#whats-saved-and-where)
- [What must stay true](#what-must-stay-true)
- [How to…](#how-to)
- [Testing a change](#testing-a-change)

## The idea in one minute

A source describes a card in XML. Leaf reads it into parts it knows (text, rows, buttons, charts), draws them in its own style, and sends taps back. The source never sends code, colours or sizes, and never gets anything about the phone beyond what's in the question.

Two rules explain most of the design:

1. **Leaf holds the state; the source holds the content.** Settings, the page you're on and the card's own `state` live in Leaf and go with every question. A source can forget everything between two questions and still answer properly, so the two can't disagree.
2. **An answer is untrusted text.** It goes through one parser with fixed limits before anything else sees it.

## Files

All in `src/external/` unless it says otherwise.

| File | What it does |
|---|---|
| `xml.ts` | A small, strict XML reader. No entities of your own, no DTDs, limited depth |
| `format.ts` | The format: types for questions and answers, `LIMITS`, `CARDKIT`, and a parser for each kind of answer. Imports nothing from React Native, so tools can run it |
| `address.ts` | Which addresses are allowed, each card's addresses under its source, and what an access key looks like |
| `ask.ts` | Every request, to servers and apps, and reading each answer |
| `carry.ts` | Takes a question there and back, with time and size limits. LeafDesk has its own (`desktop/shims/carry.ts`) |
| `question.ts` | What every question has in it, and failures in words for people, for both of those |
| `seal.ts` | Encrypts a question and opens its answer |
| `keys.ts` | Keeps access keys, in Android's Keystore by way of `expo-secure-store` |
| `store.ts` | The sources you've added, which of their cards are on, and why a card can't be used (`sourceOf`, `gap`) |
| `answers.ts` | What each card and page last said, when to ask again, taps, and lists that go on |
| `places.ts` | Which page you're on in each card |
| `glance.ts` | At a Glance items |
| `assistant.ts`, `phrases.ts` | Leaf Assistant: which card a sentence is for, and how phrases are matched |
| `apps.ts` | Trusting apps, and hearing from them when something's new |
| `images.ts`, `pictureFile.ts` | Fetches pictures and shows them from a file. LeafDesk has its own `pictureFile` |
| `Parts.tsx`, `Shapes.tsx` | Draw the parts; `Shapes` has the charts and rings |
| `SettingFields.tsx` | Draws a card's own settings |
| `SourceName.tsx` | A source's name, address and picture |
| `KeyField.tsx`, `NamedIcon.tsx`, `AppIcon.tsx` | Small pieces of UI |
| `iconList.ts`, `icons.ts` | The names a card can use for icons, and the icons |

Outside that folder:

| File | What it does |
|---|---|
| `src/root/widgets/RemoteWidget.tsx` | The card on Root: `remoteWidget` and `appCardWidget` |
| `src/root/fullPage.ts` | Lets a card in full screen handle Back, load more near the end, and keep its place |
| `src/root/retireRemote.ts` | Removes a card, or a source with everything it had |
| `src/components/settings/RemoteCardsSheet.tsx`, `AppCardsSheet.tsx` | Settings → Cards & data |
| `src/components/settings/ExternalData.tsx` | What sources keep, in Card data |
| `src/native/appCards/`, `modules/appcards-module/` | Finds and calls apps that have cards |
| `plugins/withHttp.js` | Lets the build use plain `http` at all. `address.ts` is what limits it |
| `plugins/withoutKeysInBackup.js` | Keeps access keys out of Android's backups |

## A question, start to finish

Take a card on Root that's due again:

1. **`RemoteWidget`** (`useAsking`) sees that the card is visible and `nextAskAt` has passed, and calls `askFor(cardId, page)`.
2. **`answers.ts`** checks the card can be asked for (`reach`), gathers its settings and `state` (`contextOf`), and calls `askCard` or `askPage`.
3. **`ask.ts`** makes the question, and **`carry.ts`** works out the address. For a server with a key, `seal.ts` encrypts the question. `guardedFetch` checks the address again, sends it, refuses redirects, stops an answer that gets too big and gives up after 10 seconds. An app is called through `askTrustedApp` instead.
4. **`format.ts`** parses the answer, or throws a `FormatError` with a reason a person can read.
5. **`answers.ts`** keeps it. An answer that has been overtaken by a newer question is dropped (`turns`).
6. **`RemoteWidget`** picks the view that fits (`viewOf`), and **`Parts.tsx`** draws it.

If any of it fails, the last good answer stays up with a line under it. `askFor` never throws.

## When a card is asked for

`nextAskAt` in `answers.ts` decides, and is the only place that does. In order:

| Situation | Next question |
|---|---|
| A tap is on its way | None: its answer will be the card |
| The last one failed | After a wait that starts at 1 minute and doubles, up to an hour, or longer if the server said so. Opening Root tries again once a minute has passed. A changed setting tries at once |
| No answer yet, or the settings have changed since | Now |
| The app said there's news, or a tap changed something elsewhere in the card | 10 seconds after the last answer, or now if that's passed |
| The answer had `refreshAfter` | That long after it, and never sooner than 60 seconds |
| Otherwise | When it's next shown, if the answer is over a minute old |

A card is only asked for while Leaf is in front and the card can be seen: Root is settled, it's full screen, or it's pinned and Tiles is settled. All the views come in one answer, so expanding a card asks for nothing.

The list of cards (`describe`) and the assistant's phrases are asked for again once a day, after a card has answered.

## Taps

`newEvent` gives each tap a random id, and `askFor` sends it as `ask: "event"`. While it's on its way (`sending`), another tap on the same card or page is ignored.

- **It works:** the answer replaces the card. The card's other pages are marked `outdated`, since the tap may have changed them, and typed text is cleared (`done` goes up). Then, in this order, any `message` is shown, settings in the answer are saved, and `go` is followed if you're still on the page you tapped.
- **It fails:** it's kept as `unsent`, and Try again sends it with the **same id**, so the kits can tell a repeat and not do it twice.

Swiping an item away, expanding, scrolling and typing are all Leaf's own, and send nothing.

## Pages

Leaf alone knows where you are. `places.ts` has a **trail** of page names for each card, up to 20 deep. The last is the one showing, and an empty trail is the card itself. It isn't saved, so after a restart every card is at its start.

- **Opening** (`openPage`): from a small card there's no room, so the page opens full screen. `from` remembers how long the trail was, so closing the full screen goes back to where you started (`closedFull`).
- **Back:** Android's Back and the arrow at the top both take one page off. When a page was opened by going full screen, going back from it closes the full screen too.
- **After a tap,** the source can send `go` (`back`, `start` or a page). It's only followed if you haven't moved since.
- **Answers for pages** are kept beside the card's own, under `cardId + "\n" + page` (`pageKey`). A card can send up to 10 pages along with itself, which open at once. Any other is asked for when it's opened.
- **`state` belongs to the card,** not to a page. A page's answer can change it.

## Lists that go on

A `<list id="feed" more="2">` has more to come. Near the end of a full screen (`onNearEnd`), or when Show more is tapped, `loadMore` asks `/{kind}/more` and adds what comes back, up to 500 items.

What's been loaded is kept apart from the card's answer (`useLonger`), so a refresh doesn't throw it away. It's loaded again only if the refreshed list ends somewhere else, or after a tap, and then swapped in one go so the list doesn't jump. At most 5 pieces are loaded again at once.

## Settings

A card's `<setting>`s are parsed by `parseField` and drawn by `SettingFields.tsx`. Their values are in the card's own data on Root (`RemoteCardData.settings`), so they're backed up like any card's.

- **`settingValue` is the gate.** It returns the saved value if the field still allows it, and the default if not. Everything sent to a source passes through it.
- **`isShown`** handles `when`. One that waits for a hidden setting is hidden too, and settings waiting for each other in a circle are never shown.
- **Options from the source** (`ask`, `search`) are asked for while that setting is open, 400 ms after the last letter. The names of picked options are saved in `labels`, as the source may not list them again.
- **Saved by a tap:** `saveSettings` takes only the card's own keys, and only values that `savedValue` allows. The answer already goes by the new settings, so the card isn't asked for again, unless you changed a setting while the tap was on its way.
- `section`, `note` and `button` have nothing to save (`isSaved`).

## At a Glance

`useRemoteGlance` asks each card that has `ataglance="true"` at its own address, only while Tiles is showing. So a line in At a Glance never means loading a whole card. Answers are kept for the session only, and dropped an hour after they were due again if the source goes quiet. Each remembers whose key it was asked with, and isn't shown once that key is gone.

## Leaf Assistant

Phrases come with the daily `describe` and are matched **on the phone**. A source hears nothing until one of its own phrases is said, and then gets only which phrase it was and what filled its blanks.

Matching goes in rounds, `exact`, then `variation`, then `close`, and tries every card in one round before starting the next. That way an exact match in one card beats a near miss in another. `src/assistant/answer.ts` decides where the rounds fall among Leaf's own answers.

Leaf Assistant never reads what's on an external card, so a source can't steer it with text.

## Access keys

The exact bytes are in [the reference](EXTERNAL_CARDS.md#access-keys). In Leaf:

- `seal()` encrypts the question, and gives back `open()`, which only opens the answer to that question.
- **With a key saved, nothing goes to that server unsealed,** and an unsealed answer is refused. There's no falling back.
- A key is tried before it's kept: `tryKey` uses it for one address without saving, and `giveKey` saves it once the server has taken it.
- `keyFor` answers `'lost'` when there should be a key and isn't, as after restoring a backup. Leaf then asks for it again.
- A new or removed key clears what its cards last showed (`startAfresh`).
- **Never** log a key, put one in a store that's backed up, or show one again.

## App cards

An app offers cards through a content provider with the action `com.harshpatel.leaf.action.CARDS`. The native module lists those apps **without starting them**.

- **Trust** is saved with the app's signing certificate and a random name for this phone (`thisPhone`), so trust doesn't come along in a backup.
- **Before every question,** the module checks the app is still signed by the same people. If not, the app is switched off and has to be trusted again.
- An app gets 5 seconds. A call into an app that hangs can't be cancelled, so each can have only 4 open at once.
- An app says there's news with Android's `notifyChange`, which reaches `onNews` in `apps.ts` and marks the card outdated.

## Pictures

Leaf fetches them itself and shows them from a file, as the image loader would follow a redirect and has no size limit. A server's must be on its own host, and an app's must be its own `content://`. Up to 100 are kept, for an hour, in a cache folder that's emptied after each start. From a server with a key they're sealed, so the type is worked out from the first bytes.

## CardKit versions

`CARDKIT` in `format.ts` is the format's version, apart from Leaf's own. If a card needs a newer one, `isTooNew` makes its `gap` `'newer'` and it stays off, until someone taps Use it anyway. That's remembered **for that version**, so a card that moves on asks again. An answer that turns out to be newer than the description said switches the card off then (`NewerKitError` → `setKit`).

The rule: anything that adds cards or changes what they do or how they're drawn gets a new CardKit. A change that only helps people write cards, such as a kit's type hints, keeps the same one.

The fixed lists a card picks from (styles, tones, icons and so on) are written once in each kit: `python/src/leafcards/choices.py`, the types at the top of `leafcards.ts`, and the enums in `LeafCards.kt`. `choices.test.ts` holds them to `format.ts` and `iconList.ts`.

## What's saved, and where

| What | Where | In a backup |
|---|---|---|
| Sources, what they offer, which cards are on | `canopy.remoteCards.v1` (`store.ts`) | Yes |
| A card's settings, and the names of its choices | The card itself, in `rootStore` | Yes |
| A card's last answer and `state` | `remote.answer.<card id>` | No |
| The same, from a server with a key | Memory only | No |
| Access keys | Android's Keystore | No |
| Trust in an app | With the source, tied to this phone | Only the source, not the trust |
| Pages you're on, longer lists, At a Glance items | Memory only | No |

Answers are kept apart from cards because Leaf Assistant searches card data. `SAVED_SHAPE` goes up when an old saved answer would no longer draw.

## What must stay true

Check a change against these. [LeafDesk needs changes too](#leafdesk-needs-changes-too) says what else to change for LeafDesk.

1. Every answer goes through `format.ts`, and every request through `ask.ts`.
2. Redirects are never followed, and plain `http` only goes to the home network or Tailscale.
3. Where a card comes from always shows on it, and the source can't change that. A server's own name and picture are only ever shown with its address (`SourceName.tsx`).
4. Nothing is asked for in the background, or for a card that's off. A card you're looking at on [LeafDesk](LEAFDESK_PROTOCOL.md#cards-from-outside-leaf) isn't in the background.
5. A source can only change its own card, and only in answer to a tap.
6. Nothing about the phone is sent beyond the CardKit version, the language, the time zone and what's on the card itself.
7. Keys are never logged, sent, or shown again.
8. A card made for an older CardKit keeps working.

## How to…

**Add a part or a field**

1. `format.ts`: its type, its parser and, if it can be long, a limit.
2. `Parts.tsx`: draw it. Give it a label for screen readers if it's a control.
3. All three kits: `leafcards.ts`, `python/src/leafcards/__init__.py`, `LeafCards.kt`.
4. The tests: add it to all three cards in [`tools/card-tests/cards`](../tools/card-tests/cards/), and what's expected to `kits.test.ts`.
5. The docs: a row in [the reference](EXTERNAL_CARDS.md#2-parts), and the guide if people will want it.
6. If a card could need it, and the current CardKit has been in a release, raise `CARDKIT` in `format.ts` **and each kit**, and add a row under [Versions](EXTERNAL_CARDS.md#10-versions).

**Add an address** (like `/more`): `CardPart` in `address.ts`; the question's type and answer's parser in `format.ts`; `ask…` and `PURPOSE` in `ask.ts`; the kits; `tools/check-cards.ts`; and the table in [Requests](EXTERNAL_CARDS.md#1-requests).

**Add an icon:** its name in `iconList.ts`, the icon in `icons.ts`, and the list in the guide.

**Change a limit:** `LIMITS` in `format.ts`, and the table in [Limits](EXTERNAL_CARDS.md#8-limits-and-safety). Raising one is safe. Lowering one can break cards.

## LeafDesk needs changes too

LeafDesk draws these cards with the same code ([how](LEAFDESK_PROTOCOL.md#cards-from-outside-leaf)). Nothing fails if one of these is missed:

1. Something new on `CardServer` that a card needs to be drawn: `DeskSource` (`src/desk/format.ts`) and `sourceFor` (`src/desk/cards/external.ts`). Never a key or an app's certificate.
2. A new kind of question: `Relayed` in `ask.ts`, `readQuestion` in `src/desk/features/cardSources.ts`, and `forPhone` in `desktop/shims/carry.ts`. Otherwise it's refused.
3. Something new in a card's own data that a computer may change: `editable` in `external.ts`.
4. A change to `carry.ts` or `pictureFile.ts` probably has to be made in `desktop/shims/` too.
5. A new phone-only library used by `RemoteWidget`, `Parts` or `SettingFields`: a stand-in in `desktop/shims/`, listed in `desktop/metro.config.js`.

## Testing a change

1. `bun run typecheck`, `bun run lint` and `bun run test`. Typecheck doesn't cover `tools/`. [The tests' README](../tools/card-tests/README.md) says what they cover, what they can't, and how to set up Python and Kotlin so none are skipped.
2. Start both examples and check them. The checker uses Leaf's own parser, so it can't disagree with the app:

   ```bash
   PORT=18081 bun tools/remote-cards/server.ts
   PORT=18083 bun tools/remote-cards/news.ts
   bun tools/check-cards.ts http://localhost:18081
   bun tools/check-cards.ts http://localhost:18083
   ```

3. On a phone, with both added: open a story and come back with Android's Back; scroll until more loads; change a setting; stop the server, tap something, start it again and tap Try again; restart Leaf and see the last answers come back.
4. For keys, start the example with `LEAF_KEYS` set. Check that Leaf asks for the key, and still has it after a restart.
5. For app cards, build and install [`tools/app-cards`](../tools/app-cards/).
