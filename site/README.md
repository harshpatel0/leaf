# Leaf's website

Plain pages for GitHub Pages, at https://harshpatel0.github.io/leaf/. No framework, cookies or tracking.

```bash
bun site/build.ts           # into site/dist, which isn't in git
bun site/build.ts --serve   # and shows it at http://localhost:4173/leaf/
bun site/build.ts --same-leaf   # quicker, if nothing in leaf/ or src/ changed
```

`.github/workflows/site.yml` puts it up when something it's made from changes on `master`, and after each release, which brings the apt and dnf repos.

| | |
|---|---|
| `pages/` | Each page's own part, inside `layout.html`. `build.ts` fills in `{{base}}`, `{{repo}}` and `{{icon:name}}` (from Lucide) |
| `../assets/app-icons/` | The icons of the apps on its phone, from Phosphor. The clips use them too |
| `leaf/` | Leaf itself, from `src/`, for a browser: the phone on the first page, `/try/`, and the row of cards. `made/` is the made-up phone it runs on, `phone/` is what a phone does and a browser doesn't, and `shims/` stands in for native modules |
| `scripts/site.ts` | Every page: which device you're on, the newest version, the clips and the bar |
| `scripts/home.ts` | What the phone does as you scroll, and the rest of the first page |
| `scripts/bento.ts` | The row of every card |
| `scripts/turn.ts` | The change from page to page |
| `scripts/cardkit.ts` | The card editor. It reads cards with Leaf's own parser, `src/external/format.ts` |
| `cardkit/ai.md` | What an AI reads to make a card, at `/cardkit/ai.md`. The kits and docs go beside it, and in `cardkit.zip`, which is made from what's committed |
| `leaf-packages.asc` | The key people's Linux checks our packages with |
| `build.ts` | The list of pages. Clips come from `assets/showcase`, and the privacy page from `docs/PRIVACY.md` |

Nothing in `leaf/` asks anything of the internet. A card that would gets something made up in `leaf/made/web.ts`, or hears it's offline. A new kind of card needs a place in `leaf/Bento.tsx`. Leaf Assistant's word-matching is a small copy of the phone's (`leaf/shims/assistant-module.ts`), with the phrases read out of `Understander.kt` as it builds.

It has to work without its scripts, with reduced motion, and on a phone. Keep the words few.

## Addresses to link to

They always lead to the newest release, for the device that opens them.

| | Leads to |
|---|---|
| `/download/` | The list, with your device's picked out |
| `/download/leaf/` | The ways to get Leaf. Never straight to the APK, as most phones block it |
| `/download/leafdesk/` | The installer on Windows, or the list |
| `/download/installer/` | Leaf Installer on Android and Windows, or the list |

A browser can't tell which kind of Linux you have, so that's left to you. Macs, iPhones and ARM computers are told there's nothing for them yet.

GitHub Pages can't send a real redirect, so these pages do it in the browser. Something that isn't a browser should use GitHub's own address, such as `https://github.com/harshpatel0/leaf/releases/latest/download/Leaf.apk`. That only works for Leaf and Leaf Installer, as LeafDesk has releases of its own: `site.yml` tells `build.ts` which is newest, in `LEAFDESK_TAG`.
