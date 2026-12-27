# What isn't under Leaf's licence

Leaf's code is under [version 3 of the GPL](LICENSE), with [a few added terms](ADDITIONAL_TERMS.md). These parts of the repo aren't:

| What | Where | Whose, and the licence |
|---|---|---|
| Card kits and example cards | `tools/card-kits/`, `tools/remote-cards/`, `tools/app-cards/` | © Harsh Patel, [MIT](tools/card-kits/LICENSE) |
| Photos of Kenya | `assets/backgrounds/` | © Harsh Patel. All rights reserved: they come with Leaf, and aren't for use elsewhere |
| The lake | `assets/showcase/wall.jpg`, and in the recordings | Matteo Minelli, [Unsplash licence](https://unsplash.com/license) |
| Demo photos | `assets/demo/`, and in the recordings | The photographers in `src/consts/credits.ts`, [Unsplash licence](https://unsplash.com/license) |
| Delta Icons | Seen in the recordings and stills in `assets/showcase/` and `desktop/ui/tour/clips/`. The pack itself isn't here | Leif Niemczik and contributors, [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/) |
| Glacial Indifference | `assets/fonts/` | Alfredo Marco Pradil, [Open Font License](assets/fonts/GlacialIndifference-LICENSE.txt) |
| Leaf Assistant's model | `modules/assistant-module/android/src/main/assets/leaf-embed.bin` | Trained from [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) by Sentence Transformers, [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) |

App names and logos belong to their owners.

LeafDesk and Leaf Installer download adb and scrcpy's server as they're built. Their licence is in [NOTICE.txt](desktop/src-tauri/tools/NOTICE.txt), which goes in the installers. Everything else comes from npm, Maven and crates.io under its own licence. Each release has a `LICENCES.txt` with those from npm and crates.io.

The website also has the Jost font ([Open Font License](https://openfontlicense.org)) and [Lucide](https://lucide.dev) icons ([ISC](https://lucide.dev/license)).

What Leaf credits in the app, services included, is in `src/consts/credits.ts`.
