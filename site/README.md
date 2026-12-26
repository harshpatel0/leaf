# Leaf's website

Plain pages for GitHub Pages, at https://harshpatel0.github.io/leaf/. No framework, cookies or tracking.

```bash
bun site/build.ts           # into site/dist, which isn't in git
bun site/build.ts --serve   # and shows it at http://localhost:4173/leaf/
```

`.github/workflows/site.yml` puts it up when something it's made from changes on `master`.

| | |
|---|---|
| `pages/` | Each page's own part, inside `layout.html`. `{{base}}` and `{{repo}}` are filled in by `build.ts` |
| `site.js` | Which device you're on, the newest version, and the clips |
| `build.ts` | The list of pages. Clips come from `assets/showcase`, and the privacy page from `docs/PRIVACY.md` |

## Addresses to link to

They always lead to the latest release, for the device that opens them.

| | Leads to |
|---|---|
| `/download/` | The list, with your device's first |
| `/download/leaf/` | The APK on Android, or the list |
| `/download/leafdesk/` | The installer on Windows, the two kinds on Linux, or the list |
| `/download/installer/` | Leaf Installer on Windows or Linux, or the list |

A browser can't tell which kind of Linux you have, so that's left to you. Macs, iPhones and ARM computers are told there's nothing for them yet.

GitHub Pages can't send a real redirect, so these pages do it in the browser. Something that isn't a browser should use GitHub's own address, such as `https://github.com/harshpatel0/leaf/releases/latest/download/Leaf.apk`.
