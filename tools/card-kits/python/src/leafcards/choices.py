"""Every value a card picks from a fixed list. Change a list here: the editor's hints and the kit's own checks both read it.

These are Leaf's lists. A value an older Leaf doesn't know needs a new CardKit.
"""

from typing import Literal, get_args

Style = Literal["body", "big", "title", "small", "mono", "quote"]
Tone = Literal["normal", "muted", "accent", "good", "warning", "bad"]
Size = Literal["small", "medium", "large"]
Gap = Literal["none", "small", "medium", "large"]
Align = Literal["start", "centre", "end", "spread"]
TextAlign = Literal["start", "centre", "end"]
ImageShape = Literal["card", "round", "plain"]
ListLook = Literal["plain", "stories"]
ButtonKind = Literal["plain", "main", "danger"]
TimeShow = Literal["countdown", "ago", "clock"]
Keyboard = Literal["text", "number", "email", "url"]
Status = Literal["ok", "needs_setup", "error"]
Icon = Literal[
    "activity", "alarm-clock", "alert", "apple", "archive", "arrow-down", "arrow-left", "arrow-right", "arrow-up", "baby", "back", "bars", "bath", "battery", "bed",
    "beer", "bell", "bike", "bluetooth", "book", "bookmark", "bot", "box", "briefcase", "bug", "bus", "calendar", "camera", "car", "cat", "chart", "check",
    "circle-check", "clock", "cloud", "cloud-sun", "code", "coffee", "compass", "copy", "cpu", "credit-card", "crown", "database", "dog", "dollar", "door", "download",
    "droplet", "dumbbell", "edit", "egg", "eye", "fan", "file", "film", "filter", "flag", "flame", "flower", "fog", "folder", "footprints", "fuel", "game", "gift",
    "git", "globe", "grid", "hammer", "hard-drive", "headphones", "heart", "heater", "hourglass", "house", "image", "inbox", "info", "key", "keyboard", "lamp",
    "laptop", "leaf", "lightbulb", "lightning", "link", "list", "lock", "lock-open", "mail", "map", "map-pin", "message", "mic", "minus", "monitor", "moon", "music",
    "mute", "navigation", "newspaper", "package", "paint", "parking", "pause", "percent", "phone", "pie", "piggy", "pill", "pizza", "plane", "play", "plug", "plus",
    "power", "printer", "question", "radio", "rain", "receipt", "recycle", "refresh", "repeat", "router", "ruler", "scale", "school", "scissors", "search", "send",
    "server", "settings", "share", "shield", "ship", "shopping-cart", "signal", "skip", "smartphone", "smile", "snow", "snowflake", "sofa", "sparkles", "speaker", "star",
    "stethoscope", "store", "sun", "sunrise", "sunset", "tag", "target", "terminal", "thermometer", "thumbs", "ticket", "timer", "train", "trash", "tree",
    "trending-down", "trending-up", "trophy", "truck", "tv", "umbrella", "upload", "user", "users", "utensils", "video", "volume", "wallet", "warning", "watch",
    "wifi", "wifi-off", "wind", "wrench", "x", "zap",
]

STYLES = get_args(Style)
TONES = get_args(Tone)
SIZES = get_args(Size)
GAPS = get_args(Gap)
ALIGNS = get_args(Align)
TEXT_ALIGNS = get_args(TextAlign)
IMAGE_SHAPES = get_args(ImageShape)
LIST_LOOKS = get_args(ListLook)
BUTTON_KINDS = get_args(ButtonKind)
TIME_SHOWS = get_args(TimeShow)
KEYBOARDS = get_args(Keyboard)
STATUSES = get_args(Status)
