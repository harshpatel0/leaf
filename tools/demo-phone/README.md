# Demo phone

Films the clips in `assets/showcase/` (listed in `src/showcase/clips.ts`) and in LeafDesk's tour (`desktop/ui/tour/clips/`, listed in `desktop/ui/tour/clips.ts`). It all happens in a browser, with no phone. The people, messages and photos are made up.

| File | What it does |
|---|---|
| `leaf.js` | Leaf's own clips, from the Leaf on the website (`site/leaf/`). What's on the phone is in `site/leaf/made/film.ts` |
| `leafdesk.js` | LeafDesk's, from a web export of it with its sample phone. `apps` is several windows on a made-up computer, with what's in them drawn by the script |
| `filming.js` | What both use: the page's clock goes a frame at a time, so a slow computer still gives a smooth clip |

Both need playwright and ffmpeg, and say at the top how to run them. They print when and where things happen: use that to set where the camera goes, in the two lists above. Film `tiles` before LeafDesk's `phone` and `deskScreenshot`, which show it.

The apps are the ones on the website, with real names and Phosphor's icons (regular weight, white) from `assets/app-icons/`. To add one, put its SVG there and list it in `site/leaf/made/apps.ts`. Its file is its name in small letters, without spaces.

`assets/showcase/wall.jpg` is the wallpaper on the demo phone, cropped. Leaf draws it behind the hello and the tour, and on the small phones there, so everything before setup is one phone. If you film the clips again with another wallpaper, replace it too (and `DEMO_CHOICES` in `src/showcase/look.tsx` if the theme or accent changed). It's by Matteo Minelli, on Unsplash. The photos aren't in the repo. Everyone whose photos or fonts are in a clip is credited in `src/consts/credits.ts`: change that with the clips.

## On an emulator

How the clips were made before, and nothing uses it now. `make-apps.py` and `apps.json` make stand-in apps, `pose.py` (with `mmkv.py`) fills Leaf's stores, `slow-build.sh` builds a Leaf slow enough to record, and `record.py` plays touches and records them. Never point these at your own phone: they replace Leaf's data.
