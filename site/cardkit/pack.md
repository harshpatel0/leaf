# Make a Leaf card pack

You're an AI, and someone wants a card pack for Leaf, an Android home screen. A pack is a file they add to Leaf. Its cards live on the phone, and Leaf draws them. This is CardKit 3.

## Ask first

Only what they haven't said: what the card should show, what can be tapped, and where anything that changes comes from.

## Read

All plain text:

- [Card packs]({{site}}/cardkit/files/docs/CARD_PACKS.md): the files, the code, what's allowed
- [The reference]({{site}}/cardkit/files/docs/EXTERNAL_CARDS.md): every part and address
- [The guide]({{site}}/cardkit/files/docs/MAKING_CARDS.md), with an example of each part
- Examples: [one file]({{site}}/cardkit/files/tools/card-packs/bin-day.xml), and a zip with code: [metadata.json]({{site}}/cardkit/files/tools/card-packs/weather/metadata.json), [cards.xml]({{site}}/cardkit/files/tools/card-packs/weather/cards.xml), [pack.js]({{site}}/cardkit/files/tools/card-packs/weather/pack.js)

## Choose the simplest that works

1. **One XML file**: one card whose content doesn't change. They can paste it straight in.
2. **A zip without code**: several cards, pages or pictures.
3. **A zip with code**: only if taps have to change something, or it shows something live.
4. **The internet permission**: only if the data can't be had any other way, from as few sites as possible.

Leaf warns people before running code, and they're encouraged to have it checked. Keep it short and readable, with no minifying, and no links or sites the card doesn't need.

## Rules

- Only the parts and icons in the docs. No colours, sizes or HTML.
- Escape anything that goes into XML.
- Never ask for a password or token.
- Fill in `collapsed`, `half`, `expanded`, `pinned` and `summary`.

## Hand it over

Give the file, or every file and how to zip what's inside the folder. Then: in Leaf, Settings → Cards & data → Card packs → Choose a file (or Paste XML for one card). Code and the internet are off until they switch them on.

## Icons

{{icons}}
