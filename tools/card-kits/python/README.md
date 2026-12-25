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
| `ask.settings` | The card's settings |
| `ask.state_or(start)` | The `state=` you last gave `card()`, or `start` the first time |

### Parts

`text` `icon` `badge` `row` `column` `grid` `box` `stat` `progress` `ring` `chart` `time` `image` `rows` (a list, of `item`s) `button` `switch` `choice` `slider` `stepper` `field` (somewhere to type) `link` `divider`

[The guide](../../../docs/MAKING_CARDS.md) shows what each one looks like. `help(leafcards.chart)` lists its options.

### Settings, At a Glance and Leaf Assistant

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

### With Flask, FastAPI or anything else

`cards.answer(path, body)` gives the XML for one question, or `None` for a 404:

```python
@app.post("/leaf/", defaults={"path": ""})
@app.post("/leaf/<path:path>")
def leaf(path):
    xml = cards.answer(path, request.get_json())
    return (xml, 200, {"Content-Type": "application/xml"}) if xml else ("No card here", 404)
```

`cards.run()` is for your own network: it has no login, and anyone who can reach it can use it.
