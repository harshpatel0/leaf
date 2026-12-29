# Leaf's docs

Start here. `CLAUDE.md` in the root has the commands and the architecture of the phone app; these go deeper.

| Doc | Read it before |
|---|---|
| [TERMINOLOGY.md](TERMINOLOGY.md) | Writing any words: UI copy, comments, commits |
| [SHOWCASE.md](SHOWCASE.md) | Changing the first run, the tour, the demos in Settings, or a recording |
| [LEAFDESK_NOTES.md](LEAFDESK_NOTES.md) | Touching LeafDesk: decisions and why, what isn't built, traps |
| [LEAFDESK_PROTOCOL.md](LEAFDESK_PROTOCOL.md) | Changing how the phone and the computer talk, or adding a LeafDesk feature |
| [LEAF_INSTALLER.md](LEAF_INSTALLER.md) | Changing or building the app that puts Leaf on a phone |
| [LEAF_RUNTIME.md](LEAF_RUNTIME.md) | Changing the app card makers try their cards in |
| [MAC.md](MAC.md) | Building, getting or trying the Mac apps |
| [RELEASING.md](RELEASING.md) | Making a release, or changing how Leaf and LeafDesk update |
| [PRIVACY.md](PRIVACY.md) | Adding anything that asks an outside service, or keeps something new. It's also a page on the website |
| [../site/README.md](../site/README.md) | Changing the website |
| [EXTERNAL_CARDS_CODE.md](EXTERNAL_CARDS_CODE.md) | Changing `src/external/` |
| [CARD_PACKS.md](CARD_PACKS.md) | Making a card pack, or changing what one can do |
| [EXTERNAL_CARDS.md](EXTERNAL_CARDS.md), [MAKING_CARDS.md](MAKING_CARDS.md) | The card format, and the guide for people making cards |

## The apps

| | What it is | Where | Version |
|---|---|---|---|
| **Leaf** | The Android launcher | `src/`, `modules/` | `app.json` and `package.json` |
| **LeafDesk** | Leaf on a computer, connected to the phone | `desktop/` | Its own ([where](LEAFDESK_NOTES.md#before-a-release)) |
| **Leaf Installer** | Puts Leaf on a phone from a computer, and nothing else. [The one for Android](../tools/android-installer/README.md) is separate | `desktop/installer/` | Leaf's, by itself |
| **Leaf Runtime** | Where card makers [try their cards](LEAF_RUNTIME.md) | `desktop/runtime/` | Leaf's, by itself |

LeafDesk, Leaf Installer and Leaf Runtime draw with Leaf's own code: `desktop/ui` imports `src/` as `@/`, and phone-only libraries are answered from `desktop/shims/`. So a change in `src/ui`, `src/hooks` or a card can change all of them. Leaf Runtime also uses the website's Leaf (`site/leaf/`).

## What Leaf 2.0.0 was

`CHANGELOG` in `src/consts/changelog.ts` is the list for people. For finding things in the code:

| Made in 2.0.0 | Where |
|---|---|
| First run, tour, credits | [SHOWCASE.md](SHOWCASE.md) |
| Settings that act themselves out | [SHOWCASE.md](SHOWCASE.md) |
| LeafDesk's own page in Settings, and one for each computer | `src/app/desk.tsx` |
| LeafDesk in At a Glance | `src/glance/desk.ts`, from `src/desk/activity.ts` |
| A new screenshot offered for copying, told by Android rather than looked for | `DeskScreenshots.kt` in `modules/desk-module`, `src/desk/features/glance.ts` |
| Media card with every source, the computer's too | `src/root/live/MediaPlayer.tsx`, `MediaSources.tsx`, `src/desk/players.ts`, `desktop/media` |
| Screen time that only counts the phone's own screen | `ScreenTime.kt` in `modules/usage-stats-module` |
| Paused apps' calmer screen | `src/app/blocked.tsx` |
| Leaf Assistant answering once it's back online | `src/assistant/` |
| All of LeafDesk | [LEAFDESK_NOTES.md](LEAFDESK_NOTES.md) |
| Leaf Installer | [LEAF_INSTALLER.md](LEAF_INSTALLER.md) |
