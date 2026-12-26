# Demo phone

Makes an emulator look lived in, and records the clips in `assets/showcase/` (listed in `src/showcase/clips.ts`). Everything on it is made up. Never point it at your own phone: it replaces Leaf's data.

| File | What it does |
|---|---|
| `make-apps.py`, `apps.json` | Small stand-in apps with the names and packages of ones people use, so icon packs have something to dress |
| `pose.py` | Fills Leaf's stores: drawers, cards, pins, a wallpaper, limits. `mmkv.py` reads and writes them |
| `slow-build.sh` | Builds a Leaf that runs several times slower, because an emulator without a graphics card can't draw every frame. It puts the source back afterwards. Never hand this build to anyone |
| `record.py` | Plays a script of touches (JSON, timed as in the finished clip), records it and speeds it back up |
| `leafdesk.js` | The same for LeafDesk, in a browser with its sample data. `apps` is several windows on a made-up computer, with what is in them drawn by the script. Also films the clips in LeafDesk's own tour (`desktop/ui/tour/clips`) |

To redo a clip: slow build, install, pose, Demo mode on, then `record.py`. Save the video and its first frame as a `.jpg` in `assets/showcase/`, and set where the camera goes in `clips.ts`. Then install a normal build.

Delta Icon Pack is by Leif (CC BY-NC-ND 4.0): install it on the emulator, don't add it to the repo.

`assets/showcase/wall.jpg` is the wallpaper on the demo phone, cropped. Leaf draws it behind the hello and the tour, and on the small phones there, so everything before setup is one phone. If you record the clips again with another wallpaper, replace it too (and `DEMO_CHOICES` in `src/showcase/look.tsx` if the theme or accent changed). It's by Matteo Minelli, on Unsplash. Everyone whose photos, icons or fonts are in a clip is credited in `src/consts/credits.ts`: change that with the clips.
