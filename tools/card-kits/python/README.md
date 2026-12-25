# leafcards

Make cards for the Leaf launcher in Python. You call functions; it writes the XML, escapes your text and answers Leaf. It needs Python 3.9 or newer, and nothing else.

## Install

From a copy of the Leaf repo:

```bash
pip install ./tools/card-kits/python
```

Or straight from GitHub, if your account can see the repo:

```bash
pip install "leafcards @ git+https://github.com/harshpatel0/leaf#subdirectory=tools/card-kits/python"
```

It isn't on PyPI.

## Use it

```python
from leafcards import Cards, button, card, progress, row, text

GOAL = 8
glasses = 0
cards = Cards("My server")


@cards.card("water", title="Water", icon="droplet", half=True)
def water(ask):
    global glasses
    if ask.action == "drink":
        glasses += 1
    elif ask.action == "reset":
        glasses = 0

    count = text(f"{glasses} of {GOAL}", style="big")
    add = button("Add", "drink", icon="plus", kind="main")
    bar = progress(glasses / GOAL)
    return card(
        summary=f"{glasses} of {GOAL} glasses",
        pinned=[text(f"{glasses} of {GOAL}", grow=True), add, bar],
        half=count,
        collapsed=row(count, add, align="spread"),
        expanded=[count, bar, row(add, button("Reset", "reset", confirm="Start again from zero?"))],
    )


cards.run(port=18081)
```

Run it, and check it with `bun tools/check-cards.ts http://localhost:18081` if you have the repo. Then in Leaf add your computer's address, such as `192.168.1.20:18081`, under Settings → Cards & data → Remote cards. (Remote cards and Allow http have to be on, in Settings → Backup & advanced.)

[`example.py`](example.py) is a longer one: a shopping list with typing, settings, At a Glance and Leaf Assistant.

## How it works

- **`@cards.card(kind, title=…)`** adds a card. Your function runs each time Leaf wants to draw it, and returns `card(…)`.
- **`ask.action`** is the name of what was tapped, or `None`. Do it, then return the card as it is now. A tap that Leaf sends twice only counts once.
- **`card(…)`** takes a look for each view (`collapsed`, `half`, `expanded`, `fullscreen`, `pinned`), each a part or a list of them. Or give it just parts, `card(text("Hi"))`, to use them for every view.
- **`None` and `False` are left out**, so `late and badge("Late")` works inside any list.
- A misspelt field, tone or style is an error in Python, with the names you can use.

### What `ask` has

| | |
|---|---|
| `ask.action` | What was tapped, or `None` |
| `ask.value` | The `value` of the button, or where a switch, slider, stepper or choice was put |
| `ask.inputs` | What was typed, by each field's id |
| `ask.page` | Which page, or `None` for the card itself |
| `ask.cardkit` | The CardKit version the Leaf that's asking has. This package makes cards for 3 |
| `ask.person` | Whose access key it came with, or `None` |
| `ask.settings` | The card's settings |
| `ask.state_or(start)` | The `state=` you last gave `card()`, or `start` the first time |

### Parts

`text` (with `bold`, `italic`, `strike`, `code` and `a` for words in it) `icon` `badge` `row` `column` `grid` `box` `stat` `progress` `ring` `chart` `time` `image` `rows` (a list, of `item`s) `button` `switch` `choice` `slider` `stepper` `field` (somewhere to type) `link` `divider`

[The guide](../../../docs/MAKING_CARDS.md) shows what each one looks like. `help(leafcards.chart)` lists its options.

### Settings, At a Glance and Leaf Assistant

There's a function for each kind of setting: `switch_setting`, `text_setting`, `number_setting`, `choice_setting`, `many_setting`, `list_setting`, `time_setting`, `date_setting` and `button_setting`, with `section` and `note` between them. `@water.options("key")` answers one made with `ask=True` or `search=True`, and `card(…, save={"goal": 9})` changes one after a tap.

```python
from leafcards import glance_item, number_setting

@cards.card("water", title="Water", settings=[number_setting("goal", "Glasses a day", 8, min=1, max=20)])
def water(ask):
    return card(text(f"{glasses} of {ask.settings['goal']}"))

@water.glance
def nudge(ask):  # usually nothing, so return an empty list
    return [glance_item("behind", "Time for some water", f"{glasses} so far", icon="droplet")] if glasses < 3 else []

@water.says("I drank a glass of water", "add {number} glasses of water", label="Add water")
def drank(ask):  # what's in a {blank} can be anything, so check it
    global glasses
    number = ask.inputs.get("number", "1")
    if not number.isdigit():
        return "I need a number, like 2."
    glasses += int(number)
    return f"That's {glasses}."
```

### Pages and long lists

`item("A story", open="story/12")` opens a page, drawn by `@news.page("story")`. A list with `more=` goes on as you scroll, from `@news.more("its-id")`. [The guide](../../../docs/MAKING_CARDS.md#pages) has an example.

### What you keep

If you store anything, tell Leaf, and it's listed under Settings → Card data with a Clear button:

```python
from leafcards import stored_item

@water.stores
def kept(ask):
    global glasses
    if "glasses" in ask.clear:  # erase it first
        glasses = 0
    return [stored_item("glasses", "Glasses of water", f"{glasses} today")] if glasses else []
```

### With Flask, FastAPI or anything else

`cards.handle(path, body, key)` answers one question, sealed or not:

```python
@app.post("/leaf/", defaults={"path": ""})
@app.post("/leaf/<path:path>")
def leaf(path):
    status, kind, answer = cards.handle(path, request.get_data(), request.headers.get("Leaf-Key"))
    return answer, status, {"Content-Type": kind}
```

### Private cards

```bash
pip install "./tools/card-kits/python[keys]"
python -m leafcards sam     # makes an access key for Sam
```

`Cards("My server", keys=["leaf1_sam_…"])` makes the whole server need a key, and encrypts everything both ways with it. `ask.person` is `"sam"`. [The guide](../../../docs/MAKING_CARDS.md#access-keys) has the rest. Without keys, anyone who can reach your server can use its cards.
