# Leaf's website

Plain pages for GitHub Pages, at https://harshpatel0.github.io/leaf/. No framework, cookies or tracking.

```bash
bun site/build.ts           # into site/dist, which isn't in git
bun site/build.ts --serve   # and shows it at http://localhost:4173/leaf/
```

`.github/workflows/site.yml` puts it up when something it's made from changes on `master`, and after each release, which brings the apt and dnf repos.

| | |
|---|---|
| `pages/` | Each page's own part, inside `layout.html`. `build.ts` fills in `{{base}}`, `{{repo}}` and `{{icon:name}}` (from Lucide) |
| `scripts/site.ts` | Every page: which device you're on, the newest version, the clips and the bar |
| `scripts/home.ts` | The phone you can use, and what happens as you scroll |
| `scripts/cardkit.ts` | The card editor. It reads cards with Leaf's own parser, `src/external/format.ts` |
| `leaf-packages.asc` | The key people's Linux checks our packages with |
| `build.ts` | The list of pages. Clips come from `assets/showcase`, and the privacy page from `docs/PRIVACY.md` |

It has to work without its scripts, with reduced motion, and on a phone. Keep the words few.

## Addresses to link to

They always lead to the latest release, for the device that opens them.

| | Leads to |
|---|---|
| `/download/` | The list, with your device's picked out |
| `/download/leaf/` | The ways to get Leaf. Never straight to the APK, as most phones block it |
| `/download/leafdesk/` | The installer on Windows, or the list |
| `/download/installer/` | Leaf Installer on Android and Windows, or the list |

A browser can't tell which kind of Linux you have, so that's left to you. Macs, iPhones and ARM computers are told there's nothing for them yet.

GitHub Pages can't send a real redirect, so these pages do it in the browser. Something that isn't a browser should use GitHub's own address, such as `https://github.com/harshpatel0/leaf/releases/latest/download/Leaf.apk`.
