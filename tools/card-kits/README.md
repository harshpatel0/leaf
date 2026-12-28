# Card kits and tools

Everything for making and trying cards for Leaf. New to it? Start with [the guide](../../docs/MAKING_CARDS.md).

| | |
|---|---|
| [`leafcards.ts`](leafcards.ts) | [TypeScript kit](#typescript), for servers |
| [`python/`](python/README.md) | Python kit, for servers, with its own README |
| [`LeafCards.kt`](LeafCards.kt) | [Kotlin kit](#kotlin), for Android apps |
| [`starter/`](starter/README.md) | A card where each person signs in to a service as themselves |
| [`../check-cards.ts`](../check-cards.ts) | [Checks a server](#checking-cards) the way Leaf reads it |
| [`../remote-cards/server.ts`](../remote-cards/server.ts) | Example server: disk space, and a card with every part |
| [`../remote-cards/news.ts`](../remote-cards/news.ts) | A full News card: pages, scrolling, and a list of your own feeds |
| [`../app-cards/`](../app-cards/) | Example Android app with a card. `build.sh` builds it without Gradle |

All three kits do the same work for you: they write and escape the XML, say which CardKit it's for, and make sure a tap that's sent twice is only done once. The two server kits do access keys too.

The kits and the example cards are under the [MIT licence](LICENSE), unlike the rest of Leaf: use them in anything, sold or not.

## TypeScript

One file with nothing to install. Copy `leafcards.ts` next to your own code. `cards.fetch` takes a web `Request` and gives a `Response`, so it works as it is in Bun, Deno, Cloudflare Workers and Hono.

```ts
import { button, card, Cards, item, list, page, setting, storedItem, text } from './leafcards';

const jobs = new Map([['1', 'Water the plants'], ['2', 'Put the bins out']]);
const cards = new Cards('Home');

cards.card(
  'jobs',
  {
    title: 'Jobs',
    icon: 'check',
    settings: [setting.number('most', 'Show at most', 5, { min: 1, max: 20 })],
    // "job/2" opens this with id "2".
    pages: {
      job: (ask, id) => {
        if (ask.action === 'done') {
          jobs.delete(id);
          return page({ go: 'back', message: 'Done' });
        }
        const name = jobs.get(id);
        return name ? page({ title: 'Job' }, text(name, { style: 'big' }), button('Done', 'done', { kind: 'main' })) : null;
      },
    },
    stored: () => [jobs.size > 0 && storedItem('jobs', 'Jobs', `${jobs.size} to do`, { clear: false })],
  },
  (ask) => card({ summary: `${jobs.size} to do` }, list(...[...jobs].slice(0, ask.settings.most).map(([id, name]) => item(name, { open: `job/${id}` })))),
);

Bun.serve({ port: 18085, fetch: cards.fetch });
```

**What a card can have,** besides `title`, `icon`, `about` and `half`:

| Option | For | Gets |
|---|---|---|
| `settings` | The card's settings, made with `setting.…` | |
| `options` | The choices for a setting with `ask` or `search`, by its key. Return `found([option(…)])` | `ask`, what's been typed |
| `pages` | Pages, by the first part of their name. `null` means there's no such page | `ask`, the rest of the name |
| `more` | What comes next in a `feed`, by its id. Return `moreItems(items, next)` | `ask`, where from |
| `glance` | At a Glance items, usually none | `ask` |
| `assistant` | Phrases for Leaf Assistant, and what each does | `ask` |
| `stored` | What you keep, for Card data. Erase what's in `ask.clear` first | `ask` |

**What's in `ask`:**

| | |
|---|---|
| `action`, `value` | What was tapped, or `null` |
| `inputs` | What was typed, by each input's id |
| `settings` | The card's settings. A `many` or `list` one is an array |
| `state` | What you last gave `card({ state })` |
| `page` | The page that's showing, or `null` |
| `person` | Whose access key it is, or `null` |
| `card` | A random id for this one card |
| `cardkit` | The CardKit version of the Leaf that's asking |

**Options for `new Cards(name, …)`:**

| | |
|---|---|
| `keys` | [Access keys](#access-keys) you've given out. Leave it out and the server is open to anyone who can reach it |
| `base` | The path in the address, when it [shares a port](#several-servers-on-one-port): `/news` |
| `picture` | Gives a picture's bytes, for people with a key |
| `cardkit` | A lower CardKit, if you use nothing newer, so an older Leaf keeps your cards on |

## Kotlin

One file. Copy `LeafCards.kt` into your app and extend `LeafCardProvider`. [The guide](../../docs/MAKING_CARDS.md#3-an-app-card) goes through it step by step, manifest included.

| Override | For |
|---|---|
| `cards()` | Which cards you have |
| `draw(kind, ask)` | How one looks. If `ask.action` isn't null, do that first |
| `stored(kind)`, `clear(kind, id)` | What you keep, and erasing it. You have to answer, even if it's nothing |
| `drawPage(kind, name, id, ask)` | Pages |
| `moreOf(kind, list, from, ask)` | What comes next in a list |
| `choicesFor(kind, key, typed, ask)` | Choices for a setting with `ask` or `search` |
| `glance(kind, ask)` | At a Glance. The card needs `glance = true` |
| `said(kind, ask)` | Leaf Assistant. The card needs `phrases` |
| `onlyLeaf` | `true` for anything private: no other app gets an answer. Needs Android 9 |
| `cardkit` | As in TypeScript |

- Read settings with `ask.text(…)`, `ask.number(…)`, `ask.isOn(…)` and `ask.list(…)`.
- `when` is a word of Kotlin's own, so a setting's `when` is called `on` here.
- Call `LeafCardProvider.changed(context, authority, kind)` when something's new, and Leaf asks again if the card can be seen.
- Android may stop your app at any time, so keep things in storage, not in a variable.

## Trying a server on your phone

1. Have it listen on `0.0.0.0`, not `localhost`, and let its port through your computer's firewall. The examples need `HOST=0.0.0.0`.
2. In Leaf: Settings → Backup & advanced → **Remote cards**, and **Allow http** if it isn't `https`.
3. Settings → Cards & data → Remote cards: type the address, such as `192.168.1.20:18085`, and tap Find.

Anyone who can reach the address can use an open server, so give it keys if that matters.

## Several servers on one port

The path is part of a server's address, so one program can be several servers as far as Leaf is concerned. Each has its own cards, and its own keys or none. Tell each kit where it lives with `base`:

```ts
import { card, Cards, makeKey, text } from './leafcards';

const open = new Cards('Open').card('hello', { title: 'Hello' }, () => card({}, text('Hello, anyone')));
const locked = new Cards('Private', { base: '/private', keys: [makeKey('sam')] }).card('secret', { title: 'Secret' }, (ask) => card({}, text(`Hello, ${ask.person}`)));

Bun.serve({
  port: 18086,
  fetch: (request) => (/^\/private(\/|$)/.test(new URL(request.url).pathname) ? locked : open).fetch(request),
});
```

That makes `192.168.1.20:18086` open to anyone, while `192.168.1.20:18086/private` asks for a key. (In real use, make the key once and keep it somewhere safe. This one changes with each start.)

## Access keys

They're **optional**, and up to each server. A server with keys says nothing at all to anyone without one, not even which cards it has. Leaf asks for a key only when a server wants one.

```bash
bun -e "console.log(require('./tools/card-kits/leafcards').makeKey('sam'))"
```

- Everything is encrypted with the key both ways, and the key itself is never sent.
- Give each person their own. `ask.person` is the name in it, and removing it from the list locks them out.
- **An empty list lets nobody in.** For an open server, leave `keys` out.
- Treat one like a password: keep it out of your code and out of git.
- `192.168.1.20:18086/private#leaf1_sam_…` adds the server and its key in one paste.
- The phone's and the server's clocks have to agree to within 5 minutes.

More in [the guide](../../docs/MAKING_CARDS.md#access-keys), and the exact bytes in [the reference](../../docs/EXTERNAL_CARDS.md#access-keys).

## Checking cards

```bash
bun tools/check-cards.ts http://localhost:18085                # every card, page, list and setting it can find
LEAF_KEY=leaf1_sam_… bun tools/check-cards.ts http://…/private  # with a key
bun tools/check-cards.ts card.xml                              # one answer from a file
```

It reads answers with Leaf's own code, so it says what Leaf would refuse (`✗`) or quietly ignore (`!`), with line numbers. It taps nothing. It exits with 1 if something has to be fixed, so it can go in a build.

## If you fetch what people type

News lets people add any feed, which means its server fetches addresses other people choose. Without a check, someone could use it to reach things only the server can see, like a router's settings page. `news.ts` looks up each address, and each one it's redirected to, and refuses any that aren't on the open internet. Copy that if your card does something similar.

## Changing the kits

A new part or field goes in **all three kits**, and in Leaf. The steps are in [How Leaf does it](../../docs/EXTERNAL_CARDS_CODE.md#how-to).

`bun run test` runs the same card through all three and expects the same answers. See [the tests](../card-tests/README.md).
