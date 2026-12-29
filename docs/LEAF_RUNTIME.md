# Leaf Runtime for CardKit Developers

A desktop app for trying a card while you write it, with Leaf's own code. In `desktop/runtime/`.

## Using it

Open one of these:

- a card server's address (`localhost` works)
- a card pack, as a zip, a `.cardpack` or a folder
- an XML file, or XML typed into the app

Files can be dropped on the window. Files and folders are watched, so a save shows straight away. A path can be given when starting it: `leaf-runtime my-pack/`.

- **One card** shows it pinned, folded, half width, open, full screen, in At a Glance and in its settings, moving from one to the next as Leaf does. Half width needs a `<half>` part
- **Compact cards** and **Slim pinned cards** are Leaf's own settings
- **On Leaf** puts it on Root in the website's simulated phone
- **Playground** shows every part, kind of setting and extra in this CardKit, each with XML you can change
- Style, theme, accent colour, background and a slow or missing connection can be changed
- Leaf Assistant takes the card's own phrases
- **What Leaf asked** lists each request, the XML that came back and what Leaf couldn't read

## Releases

It comes out with Leaf, under Leaf's version, for Windows, Linux and Mac, and updates itself. [RELEASING.md](RELEASING.md) has the file names.

## Building it

```sh
bun install
node site/leaf/icons.js && node site/leaf/phrases.js
cd desktop/runtime
bun run app        # run it
bun run build:app  # make the installer
cargo test --manifest-path src-tauri/Cargo.toml
```

## How it's put together

| Folder | What it is |
|---|---|
| `ui/` | The window |
| `phone/` | The website's phone (`site/leaf`) with your cards on it, in a frame inside the window |
| `bridge.ts` | What the two say to each other |
| `src-tauri/` | Reading and watching files, asking servers, running a pack's code |

A pack's code runs in QuickJS with no network, files or timers, 32 MB and 2 seconds. It never runs in the window. "Run its code" and "Use the internet" are off until you allow them, and are asked again if the pack's name or sites change.

## Not the same as a phone

- A pack's code runs in QuickJS here and in Android's engine on a phone
- Servers that need an access key can't be opened
- `http://localhost` is allowed here
