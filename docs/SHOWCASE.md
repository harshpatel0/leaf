# First run, tour and demos

How Leaf shows what it can do. All of it is in `src/showcase/`, apart from setup (`src/components/setup/`) and LeafDesk's own tour (`desktop/ui/tour/`).

| | Opened by | Code |
|---|---|---|
| **First run** | A new Leaf: hello, the tour, then setup | `src/app/onboarding.tsx`, `src/components/setup/` |
| **Tour** | Settings → About Leaf → Take the tour | `src/app/tour.tsx`, `Showcase.tsx` |
| **Tour offered after an update** | People coming from an older version | `src/components/TourSheet.tsx`, `Newcomer` in `desktop/ui/Main.tsx` |
| **Demos in Settings** | The small phone at the top of a page | `DemoStage.tsx`, `demos.tsx` |
| **LeafDesk's settings in Leaf** | Recordings in place of the small phone | `src/app/desk.tsx`, clips named `desk…` |
| **LeafDesk's tour** | First run there, and LeafDesk settings | `desktop/ui/tour/Tour.tsx` |

## Two kinds of demo

- **Drawn live** on a `MiniPhone`, by a scene in `scenes.tsx`. Used for settings, because it's in the person's own colours, font and icons, and changes as the setting does. `parts.tsx` has the pieces, `look.tsx` how it looks.
- **Recorded**, as a `Clip`. Used for the big features. `clips.ts` lists them: the video, a still, words for a screen reader, and where the camera goes when.

`Camera.tsx` moves in on what matters for both. A `Shot` is a point (0 to 1 across and down) and a zoom. Set off a little before the thing happens, stay under about 1.7 on a phone, and end on the whole picture, where the clip also starts, so it loops without a jump.

With motion turned down in Android, the camera holds still and clips are pictures. Only what you're looking at plays.

## Adding things

- **A demo for a setting:** a scene in `scenes.tsx`, an entry in `DEMOS` (`demos.tsx`) that reads the setting itself, and `demo="…"` on its `Row`. Not every setting needs one.
- **A page in the tour:** an entry in `CHAPTERS` (`Showcase.tsx`, or `Tour.tsx` for LeafDesk). A title and one short line.
- **A clip:** see `tools/demo-phone/README.md`. They're filmed in a browser, from the Leaf on the website and LeafDesk with its made-up phone, so they need no phone at all.
- **Anything by someone else** (a photo, font, icon pack or service) goes in `src/consts/credits.ts`. The first few are on the tour's last page, and all of them in Settings → About Leaf → Credits.

## Decided

- **One phone from start to finish.** Everything before setup uses the same wallpaper (`assets/showcase/wall.jpg`), Glass and accent (`DEMO_LOOK`). Your own look takes over once you're setting yours up.
- A new Leaf starts in Glass over a bundled picture. Setting up again changes nothing you don't touch, drawers included.
- **Leaf Assistant is pulled down from the camera**, until the camera glows and a frosted veil shows. Pulling down elsewhere is At a Glance. An early demo mixed them up.
- **An inline folder doesn't push its neighbours aside**: they move to a new row.
- **The apps in the clips have real names, and Phosphor's icons** (`assets/app-icons/`, MIT), as on the website. What's in them is made up. No icon pack that can't be shared.
- Few words, and no video where a picture will do.
