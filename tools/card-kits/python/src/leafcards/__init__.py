"""Make cards for Leaf without writing any XML.

    from leafcards import Cards, button, card, text

    cards = Cards("My server")

    @cards.card("hello", title="Hello", icon="smile")
    def hello(ask):
        return card(text("Hello!", style="big"), summary="Hello")

    cards.run(port=18081)

Text is escaped for you, None and False are left out (so `late and badge("Late")` works), and a field that doesn't exist is an
error here instead of something Leaf quietly ignores. What each part looks like: docs/MAKING_CARDS.md in the Leaf repo.
"""

import base64
import json
import re
import secrets
import threading
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from time import time as time_now
from typing import Optional

from .choices import (ALIGNS, BUTTON_KINDS, GAPS, IMAGE_SHAPES, KEYBOARDS, LIST_LOOKS, SIZES, STATUSES, STYLES, TEXT_ALIGNS, TIME_SHOWS, TONES,
                      Align, ButtonKind, Gap, Icon, ImageShape, Keyboard, ListLook, Size, Status, Style, TextAlign, TimeShow, Tone)

__all__ = [
    "Align", "ButtonKind", "Gap", "Icon", "ImageShape", "Keyboard", "ListLook", "Size", "Status", "Style", "TextAlign", "TimeShow", "Tone",
    "Ask", "CARDKIT", "Cards", "Element", "a", "badge", "bold", "box", "button", "button_setting", "card", "chart", "code", "choice", "choice_setting", "column",
    "date_setting", "divider", "field", "found", "glance_item", "grid", "icon", "image", "italic", "item", "link", "list_setting", "make_key", "many_setting", "more", "note", "not_for_you", "number_setting", "option", "page",
    "progress", "ring",
    "row", "rows", "slider", "stat", "stepper", "stored_item", "strike", "switch", "switch_setting", "text", "text_setting", "time", "time_setting", "section",
]

#: The CardKit version this makes cards for. A Leaf with an older one keeps them off until you say otherwise.
CARDKIT = 3

_NOT_IN_XML = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff￾￿]")


class Element:
    def __init__(self, tag, children=(), **fields):
        self.tag, self.children = tag, _flat(children)
        # refresh_after here is refreshAfter in the XML.
        self.fields = {re.sub("_(.)", lambda m: m[1].upper(), key): value for key, value in fields.items() if value is not None}

    def __str__(self):
        fields = "".join(f' {key}="{_escape(value)}"' for key, value in self.fields.items())
        inside = "".join(str(child) if isinstance(child, Element) else _escape(child) for child in self.children)
        return f"<{self.tag}{fields}>{inside}</{self.tag}>" if inside else f"<{self.tag}{fields}/>"


def _flat(children):
    out = []
    for child in children:
        if isinstance(child, (list, tuple)):
            out += _flat(child)
        elif child is not None and child is not False:
            out.append(child)
    return out


def _escape(value):
    if isinstance(value, bool):
        return "true" if value else "false"
    text = _NOT_IN_XML.sub("", str(value))
    for char, code in (("&", "&amp;"), ("<", "&lt;"), (">", "&gt;"), ('"', "&quot;"), ("\r", ""), ("\n", "&#10;")):
        text = text.replace(char, code)
    return text


def _one_of(what, value, names):
    if value is not None and value not in names:
        raise ValueError(f"{what} can't be {value!r}: use {', '.join(names)}")
    return value


def _tone(value):
    return _one_of("tone", value, TONES)


# ---------------------------------------------------------------- the parts of a card

def bold(*words):
    """Words in a `text` that look different: `text(["Read ", bold("this"), " first"])`."""
    return Element("b", words)

def italic(*words):
    return Element("i", words)

def strike(*words):
    return Element("s", words)

def code(*words):
    return Element("code", words)

def a(words, *, url=None, open=None):
    """A link inside a `text`: to a web page (`url`), or one of the card's own (`open`)."""
    if (url is None) == (open is None):
        raise ValueError("a() needs either a url or a page to open")
    return Element("a", [words], url=url, open=open)

def text(words, *, style: Optional[Style] = None, tone: Optional[Tone] = None, bold=None, strike=None, align: Optional[TextAlign] = None, lines=None, grow=None):
    return Element("text", [words], style=_one_of("style", style, STYLES), tone=_tone(tone), bold=bold, strike=strike, align=_one_of("align", align, TEXT_ALIGNS), lines=lines, grow=grow)

def icon(name: Icon, *, size: Optional[Size] = None, tone: Optional[Tone] = None):
    return Element("icon", name=name, size=_one_of("size", size, SIZES), tone=_tone(tone))

def badge(words, *, tone: Optional[Tone] = None):
    return Element("badge", [words], tone=_tone(tone))

def row(*children, gap: Optional[Gap] = None, align: Optional[Align] = None, wrap=None, scroll=None, size: Optional[Size] = None, action=None, value=None, open=None, fullscreen=None, grow=None):
    """`scroll`: swiped along, with `size` the width of the boxes, columns and pictures in it."""
    return Element("row", children, gap=_one_of("gap", gap, GAPS), align=_one_of("align", align, ALIGNS), wrap=wrap, scroll=scroll, size=_one_of("size", size, SIZES), action=action, value=value, open=open, fullscreen=fullscreen, grow=grow)

def column(*children, gap: Optional[Gap] = None, align: Optional[Align] = None, action=None, value=None, open=None, fullscreen=None, grow=None):
    return Element("column", children, gap=_one_of("gap", gap, GAPS), align=_one_of("align", align, ALIGNS), action=action, value=value, open=open, fullscreen=fullscreen, grow=grow)

def grid(*children, columns=2, gap: Optional[Gap] = None):
    return Element("grid", children, columns=columns, gap=_one_of("gap", gap, GAPS))

def box(*children, tone: Optional[Tone] = None, action=None, value=None, open=None, fullscreen=None):
    return Element("box", children, tone=_tone(tone), action=action, value=value, open=open, fullscreen=fullscreen)

def stat(label, value, *, change=None, tone: Optional[Tone] = None, icon: Optional[Icon] = None):
    return Element("stat", label=label, value=value, change=change, tone=_tone(tone), icon=icon)

def progress(value, *, tone: Optional[Tone] = None):
    return Element("progress", value=value, tone=_tone(tone))

def ring(value, words=None, *, label=None, size: Optional[Size] = None, tone: Optional[Tone] = None):
    return Element("ring", [words], value=value, label=label, size=_one_of("size", size, SIZES), tone=_tone(tone))

def chart(values, labels=None, *, bars=False, min=None, max=None, size: Optional[Size] = None, tone: Optional[Tone] = None, alt=None):
    names = None if labels is None else ",".join(str(label).replace(",", " ") for label in labels)
    return Element("chart", type="bars" if bars else "line", values=",".join(str(value) for value in values), labels=names, min=min, max=max, size=_one_of("size", size, SIZES), tone=_tone(tone), alt=alt)

def time(at, *, show: TimeShow = "countdown", style: Optional[Style] = None, tone: Optional[Tone] = None):
    """`at`: a datetime, or milliseconds since 1970."""
    return Element("time", at=int(at.timestamp() * 1000) if hasattr(at, "timestamp") else int(at), show=_one_of("show", show, TIME_SHOWS), style=_one_of("style", style, STYLES), tone=_tone(tone))

def image(src, *, alt, src_dark=None, caption=None, shape: Optional[ImageShape] = None, ratio=None, action=None, value=None, open=None, fullscreen=None):
    return Element("image", src=src, src_dark=src_dark, alt=alt, caption=caption, open=open, fullscreen=fullscreen, shape=_one_of("shape", shape, IMAGE_SHAPES), ratio=ratio, action=action, value=value)

def rows(*items, id=None, more=None, look: Optional[ListLook] = None):
    """A list, of `item`s. `more`: it goes on from there (see `@card.more`), and needs an `id`. `look="stories"`: like headlines."""
    if more is not None and not id:
        raise ValueError("A list with more needs an id")
    return Element("list", items, id=id, more=more, look=_one_of("look", look, LIST_LOOKS))

def item(title, *, detail=None, trailing=None, icon: Optional[Icon] = None, image=None, checked=None, progress=None, badge=None, tone: Optional[Tone] = None, action=None, value=None, open=None, fullscreen=None):
    return Element("item", [title], open=open, fullscreen=fullscreen, detail=detail, trailing=trailing, icon=icon, image=image, checked=checked, progress=progress, badge=badge, tone=_tone(tone), action=action, value=value)

def button(label, action=None, *, value=None, icon: Optional[Icon] = None, kind: Optional[ButtonKind] = None, confirm=None, open=None, fullscreen=None, copy=None, share=None):
    """Sends `action`, or does something Leaf sees to itself: `open` a page, `fullscreen`, `copy` or `share` some text."""
    if not any((action, open, fullscreen, copy, share)):
        raise ValueError("A button needs something to do: an action, open, fullscreen, copy or share")
    return Element("button", [label], open=open, fullscreen=fullscreen, copy=copy, share=share, action=action, value=value, icon=icon, kind=_one_of("kind", kind, BUTTON_KINDS), confirm=confirm)

def switch(label, action, on):
    return Element("switch", [label], action=action, on=bool(on))

def choice(action, options, value, *, label=None, scroll=None):
    """`options`: {"value": "Label"}, or a list when they're the same. `scroll`: on one line, swiped along."""
    pairs = options.items() if isinstance(options, dict) else [(option, option) for option in options]
    return Element("choice", [Element("option", [name], value=key) for key, name in pairs], action=action, value=value, label=label, scroll=scroll)

def slider(label, action, value, *, min=0, max=100, step=None, unit=None):
    return Element("slider", [label], action=action, value=value, min=min, max=max, step=step, unit=unit)

def stepper(label, action, value, *, min=None, max=None, step=None, unit=None):
    return Element("stepper", [label], action=action, value=value, min=min, max=max, step=step, unit=unit)

def field(id, *, label=None, placeholder=None, value=None, action=None, keyboard: Optional[Keyboard] = None, lines=None, paste=None, grow=None):
    """Somewhere to type. What's typed comes back in `ask.inputs[id]`. `paste`: with a button for that."""
    return Element("input", id=id, paste=paste, label=label, placeholder=placeholder, value=value, action=action, keyboard=_one_of("keyboard", keyboard, KEYBOARDS), lines=lines, grow=grow)

def link(words, url):
    return Element("link", [words], url=url)

def divider():
    return Element("divider")

def card(*parts, summary=None, collapsed=None, half=None, expanded=None, fullscreen=None, pinned=None, title=None, message=None, refresh_after=None, status: Optional[Status] = None, state=None, pages=None, go=None, save=None):
    """The whole card: a look for each view (a part or a list of them), or just parts, used for every view.
    `pages`: up to 10 to send along, so they open at once: {"story/12": page(...)}. `go`: where to go after a tap: "back", "start" or a page.
    `save`: settings to change after a tap, by key. For one that's a list, all of it: [option("nrl", "NRL")]."""
    looks = {"pinned": pinned, "half": half, "collapsed": collapsed, "expanded": expanded, "fullscreen": fullscreen}
    if parts and any(look is not None for name, look in looks.items() if name != "pinned"):
        raise ValueError("Give card() either parts for every view, or a look for each view, not both")
    views = [Element(name, look if isinstance(look, (list, tuple)) else [look]) for name, look in looks.items() if look is not None]
    along = [Element("page", made.children, **{**made.fields, "version": None, "name": name}) for name, made in (pages or {}).items()]
    return Element("card", [_state(state), _saves(save), views, along, parts], version=CARDKIT, go=go, title=title, summary=summary, message=message, refresh_after=refresh_after, status=_one_of("status", status, STATUSES))


def _state(state):
    return None if state is None else Element("state", [state if isinstance(state, str) else json.dumps(state)])

def page(*parts, title=None, message=None, refresh_after=None, status: Optional[Status] = None, state=None, go=None, save=None):
    """One of a card's pages. `title` goes next to Back. `state` replaces the card's."""
    return Element("page", [_state(state), _saves(save), parts], version=CARDKIT, title=title, message=message, refresh_after=refresh_after, status=_one_of("status", status, STATUSES), go=go)

def more(items, next=None):
    """What comes next in a list. `next`: where to go on from after this; leave it out at the end."""
    return Element("more", items, version=CARDKIT, next=next)


# ---------------------------------------------------------------- settings

# Every one takes `when`: only shown while another setting is on ("alerts") or is something ("mode=train").

def _setting(type, key, label, options=(), chosen=(), **fields):
    if isinstance(options, dict):
        options = [option(value, name) for value, name in options.items()]
    made = [one if isinstance(one, Element) else option(one, one) for one in options]
    for one in made:
        if one.fields["value"] in chosen:
            one.fields["selected"] = True
    return Element("setting", made, key=key, type=type, label=label, **fields)

def option(value, label, *, detail=None, icon: Optional[Icon] = None, image=None):
    """One thing a setting can be, with more to show for it than a name."""
    return Element("option", [label], value=value, detail=detail, icon=icon, image=image)

def found(options, message=None):
    """What a setting can be, for `@card.options`. `message`: said when there's nothing."""
    return Element("options", options, version=CARDKIT, message=message)

def switch_setting(key, label, default=False, *, help=None, when=None):
    return _setting("switch", key, label, default=default, help=help, when=when)

def text_setting(key, label, default="", *, placeholder=None, keyboard: Optional[Keyboard] = None, help=None, when=None):
    return _setting("text", key, label, default=default, placeholder=placeholder, keyboard=_one_of("keyboard", keyboard, KEYBOARDS), help=help, when=when)

def number_setting(key, label, default, *, min=None, max=None, step=None, unit=None, help=None, when=None):
    return _setting("number", key, label, default=default, min=min, max=max, step=step, unit=unit, help=help, when=when)

def choice_setting(key, label, options=(), default=None, *, ask=None, search=None, placeholder=None, help=None, when=None):
    """`ask`: the choices come from `@card.options(key)`, which can go by the other settings. `search`: the same, by what's typed."""
    return _setting("choice", key, label, options, default=default, ask=ask, search=search, placeholder=placeholder, help=help, when=when)

def many_setting(key, label, options=(), default=(), *, ask=None, search=None, placeholder=None, help=None, when=None):
    """Any of several. The value is a list."""
    return _setting("many", key, label, options, default, ask=ask, search=search, placeholder=placeholder, help=help, when=when)

def list_setting(key, label, options=(), default=(), *, ask=None, search=None, typed=None, max=None, placeholder=None, help=None, when=None):
    """Theirs to add to, put in order and take from. `options` are suggestions; `typed`: anything they type can go in it. The value is a list."""
    return _setting("list", key, label, options, default, ask=ask, search=search, typed=typed, max=max, placeholder=placeholder, help=help, when=when)

def time_setting(key, label, default="", *, help=None, when=None):
    '''"07:30", or empty.'''
    return _setting("time", key, label, default=default, help=help, when=when)

def date_setting(key, label, default="", *, help=None, when=None):
    '''"2026-12-25", or empty.'''
    return _setting("date", key, label, default=default, help=help, when=when)

def button_setting(label, action=None, *, value=None, open=None, button=None, confirm=None, danger=None, help=None, when=None):
    """Sends `action` to the card, or opens one of its pages. `button`: what's on it."""
    if not (action or open):
        raise ValueError("A button needs something to do: an action, or a page to open")
    return _setting("button", None, label, action=action, value=value, open=open, button=button, confirm=confirm, danger=danger, help=help, when=when)

def section(label, *, when=None):
    return _setting("section", None, label, when=when)

def note(words, *, when=None):
    return _setting("note", None, words, when=when)

def _saves(save):
    return [Element("setting", value, key=key) if isinstance(value, (list, tuple)) else Element("setting", key=key, value=value) for key, value in (save or {}).items()]


# ---------------------------------------------------------------- At a Glance

def glance_item(id, title, words=None, *, icon: Optional[Icon] = None, at=None, until=None, button=None, action=None, value=None, open=None):
    return Element("item", [words], id=id, title=title, open=open, icon=icon, at=at, until=until, button=button, action=action, value=value)


# ---------------------------------------------------------------- stored data

def stored_item(id, title, words=None, *, size=None, clear=None):
    """One thing you keep. `size`: bytes, if you know. `clear=False`: it can't be erased from Leaf."""
    return Element("item", [words], id=id, title=title, size=size, clear=clear)


# ---------------------------------------------------------------- access keys

_KEY = re.compile("leaf1_([a-z0-9-]{1,32})_([A-Za-z0-9_-]{43})")
_NONCE = 12
_OLDEST_MS = 5 * 60_000  # A sealed question this old, or already seen, isn't answered: someone may be playing back what they overheard.


def make_key(id):
    """A new access key for one person. `id` is your own name for them, which isn't secret; the whole key is."""
    key = f"leaf1_{id}_{base64.urlsafe_b64encode(secrets.token_bytes(32)).decode().rstrip('=')}"
    if not _KEY.fullmatch(key):
        raise ValueError("A key's name can only have small letters, digits and -")
    return key


def _cipher(key):
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError:
        raise RuntimeError('Access keys need the cryptography package: pip install "leafcards[keys]"') from None
    return AESGCM(base64.urlsafe_b64decode(_KEY.fullmatch(key)[2] + "="))


class Refused(Exception):
    """Why a question isn't answered, as an http status."""

    def __init__(self, status):
        super().__init__(status)
        self.status = status


def not_for_you():
    """`raise not_for_you()` for a card, or a part of one, that isn't for `ask.person`."""
    return Refused(403)


# ---------------------------------------------------------------- answering Leaf

class Ask:
    """What Leaf sent. `action` is None unless someone tapped something (or said it)."""

    def __init__(self, sent, person=None):
        event = sent.get("event") or {}
        self.sent = sent
        self.person = person  # Whose access key it came with; None: nobody's.
        self.clear = [str(id) for id in sent.get("clear") or []]  # In @hello.stores: what to erase first.
        self.card = sent.get("card")
        self.cardkit = sent.get("version") or 1  # What the Leaf that's asking has.
        self.page = sent.get("page")  # The page that's asked for, or was tapped; None: the card itself.
        self.settings = sent.get("settings") or {}
        self.state = sent.get("state")
        self.action = event.get("action") or sent.get("action")
        self.value = event.get("value")
        self.inputs = event.get("inputs") or sent.get("inputs") or {}
        self.id = event.get("id") or sent.get("id")

    def state_or(self, start):
        """The state you last gave `card()`, or `start` the first time."""
        return json.loads(self.state) if self.state else start


class Card:
    def __init__(self, draw, fields, settings):
        self.draw, self.fields, self.settings = draw, fields, settings
        self.pages, self.lists, self.choices = {}, {}, {}
        self.draw_glance, self.tell_stored, self.phrases = None, None, []

    def page(self, name):
        """@news.page("story"): draws "story/12", as `draw(ask, "12")`. Return a `page`, or None if there's no such page."""
        def add(draw):
            self.pages[name] = draw
            return draw
        return add

    def more(self, id):
        """@news.more("feed"): what comes next in the list with that id, as `more_of(ask, start)`. Return `more(items, next)`."""
        def add(draw):
            self.lists[id] = draw
            return draw
        return add

    def options(self, key):
        """@sport.options("team"): what the setting with that key can be, as `teams(ask, typed)`. Return `found([option(...)])`."""
        def add(find):
            self.choices[key] = find
            return find
        return add

    def glance(self, draw):
        """@hello.glance: return a list of `glance_item`s, usually an empty one."""
        self.draw_glance = draw
        return draw

    def stores(self, tell):
        """@hello.stores: erase what's in `ask.clear`, then return a `stored_item` for each thing you keep."""
        self.tell_stored = tell
        return tell

    def says(self, *phrases, label, confirm=None):
        """@hello.says("say hello to {name}", label="Say hello"): return what Leaf should say, or [that, line, line…]."""
        def add(run):
            self.phrases.append((run.__name__, phrases, label, confirm, run))
            return run
        return add


class Cards:
    def __init__(self, name, *, image=None, keys=None, picture=None, cardkit=CARDKIT):
        """`image`: a small square picture of your own, on this server ("/icon.png"). Leaf shows it with the name, beside your address.
        `keys`: the access keys you've given out (`make_key`), or a function from a key's name to the key. With this,
        nobody without one gets anything, not even the list of cards (so an empty list lets nobody in). `picture(src, person)`: the bytes of a picture your cards show, for people with a key.
        `cardkit`: the CardKit your cards need, if you've used nothing newer: a Leaf that has it keeps them on."""
        self.cardkit = cardkit
        self.name, self.image, self.cards, self.picture = name, image, {}, picture
        self._key_of = keys
        if keys is not None and not callable(keys):
            known = {found[1]: key for key in keys if (found := _KEY.fullmatch(key))}
            if len(known) < len(keys):
                raise ValueError("Each access key has to be a whole one from make_key, with a name of its own")
            self._key_of = known.get
        self._seen, self._lock = {}, threading.Lock()
        self._done = deque(maxlen=500)

    def card(self, kind, *, title, icon: Optional[Icon] = None, about=None, half=None, settings=()):
        if not re.fullmatch("[A-Za-z0-9_-]+", kind):
            raise ValueError("A card's kind can only have letters, digits, - and _")

        def add(draw):
            self.cards[kind] = Card(draw, dict(kind=kind, title=title, icon=icon, about=about, half=half), settings)
            return self.cards[kind]
        return add

    def answer(self, path, sent, person=None):
        """The XML for one of Leaf's questions, or None if there's nothing at that address. `person`: whose key it came with."""
        kind, _, part = path.strip("/").partition("/")
        if person is None and self._key_of is not None:
            raise Refused(401)
        if not kind:
            return str(Element("cards", [self._describe(card) for card in self.cards.values()], version=self.cardkit, name=self.name, image=self.image))
        card = self.cards.get(kind)
        if not card:
            return None
        ask = Ask(sent, person)
        if not ask.id or part == "assistant":
            return self._part(card, part, ask)
        # Try again sends the same id: it's been done, so only show how things are now.
        if ask.id in self._done:
            ask.action = None
            return self._part(card, part, ask)
        self._done.append(ask.id)
        try:
            return self._part(card, part, ask)
        except Exception:
            self._done.remove(ask.id)  # It wasn't done after all.
            raise

    def _part(self, card, part, ask):
        made = self._make(card, part, ask)
        if made is None:
            return None
        made.fields["version"] = self.cardkit
        return str(made)

    def _make(self, card, part, ask):
        if not part:
            return card.draw(ask)
        if part == "page" and ask.page:
            name, _, id = ask.page.partition("/")
            made = card.pages[name](ask, id) if name in card.pages else None
            return page(status="error", message="This page isn’t there any more.") if made is None else made
        if part == "options" and ask.sent.get("key") in card.choices:
            return card.choices[ask.sent["key"]](ask, ask.sent.get("query") or "")
        if part == "more" and ask.sent.get("list") in card.lists:
            return card.lists[ask.sent["list"]](ask, ask.sent.get("from"))
        if part == "ataglance" and card.draw_glance:
            return Element("ataglance", card.draw_glance(ask) or [])
        if part == "data" and card.tell_stored:
            return Element("data", card.tell_stored(ask) or [])
        if part == "assistant" and card.phrases:
            return self._assist(card, ask)
        return None

    def handle(self, path, body, key=None):
        """For use with any web framework: the path after your address, the raw body, and the `Leaf-Key` header if there is one.
        Returns the status, the content type and the bytes to answer with."""
        path = path.strip("/")
        try:
            if key is not None:
                return 200, "application/leaf-sealed", self._answer_sealed(path, body, key)
            xml = self.answer(path, json.loads(body))
            return (404, "text/plain", b"No card here.") if xml is None else (200, "application/xml; charset=utf-8", xml.encode())
        except Refused as no:
            return no.status, "text/plain", b"No."

    def _answer_sealed(self, path, body, id):
        """A question sealed with someone's key. Whatever is wrong with it, all that's said is no."""
        key = self._key_of(id) if self._key_of else None
        found = key and _KEY.fullmatch(key)
        if not found or found[1] != id:
            raise Refused(401)
        cipher, nonce = _cipher(key), body[:_NONCE]
        try:
            sent = json.loads(cipher.decrypt(nonce, body[_NONCE:], b"leaf1 request"))
        except Exception:
            raise Refused(401) from None
        now = time_now() * 1000
        with self._lock:
            self._seen = {old: at for old, at in self._seen.items() if now - at <= 2 * _OLDEST_MS}
            if sent.get("to") != path or abs(now - sent.get("time", 0)) > _OLDEST_MS or (id, nonce) in self._seen:
                raise Refused(409)
            self._seen[id, nonce] = now
        if sent.get("ask") == "picture" and not path:
            answer = self.picture(str(sent.get("src")), id) if self.picture else None
        else:
            answer = self.answer(path, sent, id)
        if answer is None:
            raise Refused(404)
        fresh = secrets.token_bytes(_NONCE)
        return fresh + cipher.encrypt(fresh, answer.encode() if isinstance(answer, str) else answer, b"leaf1 answer " + nonce)

    def _describe(self, card):
        return Element("card", card.settings, **card.fields, data=bool(card.tell_stored) or None, ataglance=bool(card.draw_glance) or None, assistant=bool(card.phrases) or None)

    @staticmethod
    def _assist(card, ask):
        if ask.sent.get("ask") == "actions":
            return Element("assistant", [Element("action", [Element("say", [phrase]) for phrase in phrases], id=id, label=label, confirm=confirm) for id, phrases, label, confirm, _ in card.phrases])
        run = next((run for id, _, _, _, run in card.phrases if id == ask.action), None)
        said = run(ask) if run else "I don’t know how to do that any more."
        say, *lines = said if isinstance(said, (list, tuple)) else [said]
        return Element("reply", [Element("line", [line]) for line in lines], say=say)

    def run(self, port, host="0.0.0.0", base=""):
        """Answers Leaf until it's stopped. `base`: the path in the address you add, if any. Anyone who can reach it can use it."""
        cards = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                path = self.path.partition("?")[0]
                if not path.startswith(base):
                    return self._send(404, "No card here.")
                try:
                    size = int(self.headers.get("Content-Length") or 0)
                    body = self.rfile.read(min(size, 1_000_000))
                    status, type, answer = cards.handle(path[len(base):], body, self.headers.get("Leaf-Key"))
                except Exception as problem:
                    self.log_error("%s: %r", path, problem)
                    return self._send(500, "Something went wrong. The server's own log says what.")
                self._send(status, answer, type)

            def do_GET(self):
                self._send(200, "Cards for Leaf. Add this address in Leaf.")

            def _send(self, status, body, type="text/plain"):
                data = body.encode() if isinstance(body, str) else body
                self.send_response(status)
                self.send_header("Content-Type", type)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        print(f"Cards on http://{host}:{port}{base}")
        ThreadingHTTPServer((host, port), Handler).serve_forever()
