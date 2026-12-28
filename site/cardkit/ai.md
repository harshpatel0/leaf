# Make a Leaf card

You're an AI, and someone wants a card for Leaf, an Android home screen. A card comes from their own server (or their own Android app), which describes it. Leaf draws it, and never runs their code.

Everything is here. This is CardKit 3.

If they want a file to add to Leaf rather than a server or an app, that's a card pack: read [pack.md]({{site}}/cardkit/pack.md) instead.

## Ask first

Only what they haven't said:

1. What should the card show, and what can be tapped?
2. Where does it come from: nowhere, a public API, or their account on a service?
3. Will anyone else use it, each with their own account?
4. Where will the server run? Is there an `https` address for it?

Then build it, check it, and tell them how to add it.

## Read what you need

All plain text:

- [The guide]({{site}}/cardkit/files/docs/MAKING_CARDS.md), with an example of every part
- [The reference]({{site}}/cardkit/files/docs/EXTERNAL_CARDS.md)
- [TypeScript kit]({{site}}/cardkit/files/tools/card-kits/leafcards.ts), one file
- [Python kit]({{site}}/cardkit/files/tools/card-kits/python/README.md), in [one module]({{site}}/cardkit/files/tools/card-kits/python/src/leafcards/__init__.py)
- [Kotlin kit]({{site}}/cardkit/files/tools/card-kits/LeafCards.kt), for Android apps

## Start from this

Python: `pip install "leafcards @ git+{{repo}}#subdirectory=tools/card-kits/python"`

```python
from leafcards import Cards, button, card, progress, row, stored_item, text

GOAL = 8
glasses = 0
cards = Cards("My server")


@cards.card("water", title="Water", icon="droplet", half=True)
def water(ask):
    global glasses
    if ask.action == "drink":
        glasses += 1

    count = text(f"{glasses} of {GOAL}", style="big")
    add = button("Add", "drink", icon="plus", kind="main")
    bar = progress(glasses / GOAL)
    return card(
        summary=f"{glasses} of {GOAL} glasses",
        pinned=[text(f"{glasses} of {GOAL}", grow=True), add, bar],
        half=count,
        collapsed=row(count, add, align="spread"),
        expanded=[count, bar, add],
    )


@water.stores
def kept(ask):
    global glasses
    if "glasses" in ask.clear:  # erase it first
        glasses = 0
    return [stored_item("glasses", "Glasses of water", f"{glasses} today")] if glasses else []


cards.run(port=18081)
```

In TypeScript, copy `leafcards.ts` beside your file. The guide and the kit's comments show the same calls.

## Rules

- Use a kit. Never build XML by joining strings.
- Only the parts and icons in the docs. No colours, sizes, HTML or scripts.
- After a tap, do it and return the whole card as it is now.
- Fill in `collapsed`, `expanded`, `pinned` and `summary`. Keep `collapsed` to about two lines.
- Answer within 10 seconds. Cache calls to other services and keep within their limits.
- If the card keeps anything, list it as stored data and erase it when asked.
- Never ask for a password or token in a card, its inputs or its settings.

## Accounts, and more than one person

Start from the [starter]({{site}}/cardkit/files/tools/card-kits/starter/README.md). Its files are beside it: [service]({{site}}/cardkit/files/tools/card-kits/starter/service.ts), [server]({{site}}/cardkit/files/tools/card-kits/starter/server.ts), [accounts]({{site}}/cardkit/files/tools/card-kits/starter/accounts.ts), [connect]({{site}}/cardkit/files/tools/card-kits/starter/connect.ts), [admin]({{site}}/cardkit/files/tools/card-kits/starter/admin.ts).

- An **access key** for each person says who's asking: `ask.person`. They paste it into Leaf once.
- Their **sign-in to the service** is kept on the server under that name. They give it on a web page the server hosts, or type it on the server.
- Choose the account from `ask.person` only, never from settings, inputs, `value` or `state`.
- Keep anything cached apart for each person.
- Keep keys and tokens out of git and logs.

## Check it

The checker reads cards as Leaf does. It needs the repo and [bun](https://bun.sh):

```bash
git clone --depth 1 {{repo}} && cd leaf
bun tools/check-cards.ts http://localhost:18081
LEAF_KEY=leaf1_sam_… bun tools/check-cards.ts http://localhost:18081
```

Fix until it says "All good." It taps nothing, so test taps yourself. If you can't run it, say you haven't.

## Tell them how to add it

1. Run the server where the phone can reach it (`0.0.0.0`, not `localhost`).
2. In Leaf: Settings → Backup & advanced → Remote cards, and Allow http for a home address without `https`.
3. Settings → Cards & data → Remote cards: type the address (`address#key` if it has keys) and tap Find.

## Icons

{{icons}}
