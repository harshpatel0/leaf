"""A shopping list on Leaf: tick things off, add more by typing or by asking Leaf Assistant.

    pip install ./tools/card-kits/python
    python3 tools/card-kits/python/example.py

Then add this computer's address in Leaf, such as 192.168.1.20:18081.
"""

from leafcards import Cards, button, card, field, glance_item, item, number_setting, progress, ring, row, rows, stored_item, text

cards = Cards("Shopping server")
shopping = {"Milk": False, "Bread": True, "Fish & chips": False}  # what to buy, and whether it's in the trolley


# Leaf runs this whenever it wants to draw the card, and after every tap.
@cards.card("shopping", title="Shopping", icon="shopping-cart", half=True, about="What to buy.",
            settings=[number_setting("nudge", "Remind me at this many things", 3, min=1, max=20)])
def draw(ask):
    # 1. If something was tapped, do it.
    if ask.action == "tick" and ask.value in shopping:
        shopping[ask.value] = not shopping[ask.value]
    elif ask.action == "add" and ask.inputs.get("new", "").strip():
        shopping[ask.inputs["new"].strip()] = False
    elif ask.action == "clear":
        for name in [name for name, done in shopping.items() if done]:
            del shopping[name]

    # 2. Say how the card looks now.
    left = sum(not done for done in shopping.values())
    full = 1 - left / len(shopping) if shopping else 1
    words = f"{left} to buy" if left else "All done"
    return card(
        summary=words,
        pinned=[text(words), progress(full)],
        half=ring(full, str(left), label="to buy", size="large"),
        collapsed=text(words, style="big"),
        expanded=[
            text(words, style="title"),
            rows(*[item(name, checked=done, action="tick", value=name) for name, done in shopping.items()]),
            row(field("new", placeholder="Something else", action="add", grow=True), button("Add", "add", icon="plus", kind="main")),
            any(shopping.values()) and button("Clear what's ticked", "clear", icon="trash"),
        ],
    )


# Shown in At a Glance, only when there's a lot to buy.
@draw.glance
def nudge(ask):
    left = [name for name, done in shopping.items() if not done]
    if len(left) < ask.settings.get("nudge", 3):
        return []
    return [glance_item("shop", f"{len(left)} things to buy", ", ".join(left[:3]), icon="shopping-cart")]


# Listed under Settings → Card data in Leaf, where Clear empties it.
@draw.stores
def kept(ask):
    if "list" in ask.clear:
        shopping.clear()
    return [stored_item("list", "Shopping list", f"{len(shopping)} things")] if shopping else []


# "Put eggs on my shopping list", said to Leaf Assistant.
@draw.says("put {thing} on my shopping list", "add {thing} to my shopping list", label="Add to the shopping list")
def put(ask):
    thing = ask.inputs["thing"].capitalize()
    shopping[thing] = False
    return f"Added {thing}."


if __name__ == "__main__":
    cards.run(port=18081)
