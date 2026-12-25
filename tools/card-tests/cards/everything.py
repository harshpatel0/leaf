"""The same card as everything.ts, with the Python kit. Run with a port, then any access keys."""
import sys

from leafcards import *

NASTY = '<&"> \x01\n\ud83dé😀'
KEYS = sys.argv[2:]
cards = Cards("Test & co", image="/icon.png", keys=KEYS or None)
count = 0
crashed = False


@cards.card("all", title="All", icon="zap", about="Everything", half=True, settings=[
    section("Section"),
    many_setting("many", "Many", {"a": "A", "b": "B"}, ["b"]),
    list_setting("list", "List", search=True, max=3),
    time_setting("time", "Time", "07:30", when="many=b"),
    date_setting("date", "Date"),
    number_setting("number", "Number", 8, min=1, max=20, unit="cm"),
    choice_setting("choice", "Choice", {"x": "X", "y": "Y"}, "y"),
    text_setting("text", "Text", "hi", placeholder="Type"),
    switch_setting("switch", "Switch", True, help="On or off"),
    button_setting("Reset", "reset", button="Do it", confirm="Sure?", danger=True),
    note("Note"),
])
def draw(ask):
    global count, crashed
    if ask.action == "crash" and not crashed:
        crashed = True
        raise ValueError("On purpose")
    if ask.action == "add":
        count += 1
    if ask.action == "reset":
        return card(text("reset"), save={"many": [], "list": [option("z", "Zed")], "time": "08:00"})
    return card(
        summary=f"{count}",
        state=count,
        refresh_after=60,
        pages={"story/1": page(text("1"), title="One")},
        pinned=[text("pin"), progress(0.5)],
        half=text("half"),
        fullscreen=text("full"),
        collapsed=text(f"{ask.action or 'none'} {'+'.join(ask.settings['many'])}"),
        expanded=[
            text(NASTY, style="big", tone="warning", bold=True),
            icon("smile", size="small"),
            badge("b", tone="good"),
            row(text("x"), text("y"), gap="none", scroll=True, size="large"),
            column(divider()),
            grid(stat("l", 1, change="+1", icon="zap"), ring(0.5, "50%")),
            box(text("t"), tone="bad", open="story/1", fullscreen=True),
            chart([1, 2.5], ["a,b", "c"], bars=True, min=0),
            time(1798182000000, show="clock"),
            image("/a.png", alt="a", src_dark="/b.png", caption="c"),
            rows(item("i", checked=True, progress=0.25, action="z"), id="feed", more=1, look="stories"),
            rows(item("plain")),
            button("Add", "add", kind="main"),
            button("Copy", copy="words", icon="copy"),
            switch("s", "f", True),
            choice("c", {"x": "X"}, "x", scroll=True),
            slider("s", "v", 3, max=9),
            stepper("s", "w", 3),
            field("id", keyboard="email", lines=3, paste=True),
            link("w", "https://a.b/"),
        ],
    )


@draw.options("list")
def options(ask, typed):
    return found([option(f"{typed}{len(ask.settings['many'])}", f"Found {typed}", detail="d", icon="star")], "None")


@draw.page("story")
def story(ask, id):
    if id == "gone":
        return None
    if ask.action == "delete":
        return page(go="back", message="Deleted")
    return page(text(["a ", bold("b"), italic("i"), a("web", url="https://a.com/"), a("page", open="story/2")]), button("Delete", "delete"), title=f"Story {id}")


@draw.more("feed")
def feed(ask, start):
    return more([item(f"item {start}", open="story/9")], 2 if start == "1" else None)


@draw.glance
def glance(ask):
    return [glance_item("g", "Glance", "words", icon="zap", button="Go", action="go")]


@draw.says("say hi to {name}", label="Hi", confirm="Sure?")
def hi(ask):
    return [f"Hi {ask.inputs['name']}", "line"]


@draw.stores
def stored(ask):
    global count
    if "count" in ask.clear:
        count = 0
    return [stored_item("count", "Count", f"{count} kept", size=12, clear=True), stored_item("log", "Log", "fixed", clear=False)]


cards.run(int(sys.argv[1]), host="127.0.0.1")
