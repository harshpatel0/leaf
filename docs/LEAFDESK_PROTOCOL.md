# How Leaf and LeafDesk talk

What the code does today. The plan, and why things are this way, is in [LEAFDESK.md](LEAFDESK.md).

| Part | Where |
| --- | --- |
| Phone: server, pairing, keys | `modules/desk-module/` (Kotlin) |
| Phone: which cards to send, and making changes | `src/desk/`, screen in `src/app/desk.tsx` |
| Computer: finding the phone, pairing, connection, encrypted cache | `desktop/core/` (Rust) |
| Computer: window, tray, popups, clipboard, keychain, web requests | `desktop/src-tauri/` |
| Computer: what's in the window (Leaf's own card code, through react-native-web) | `desktop/ui/`, stand-ins for phone-only libraries in `desktop/shims/` |

The message types are in `src/desk/format.ts`, which both sides import.

## How it's put together

Each side is a small core that knows about connections, and features that don't:

| | Core | Features | What a feature is |
| --- | --- | --- | --- |
| Phone | `src/desk/sync.ts` | `src/desk/features/` | `src/desk/feature.ts` |
| Window | `desktop/ui/link/link.ts` | `desktop/ui/features/` | `desktop/ui/link/feature.ts` |
| Rust | `desktop/src-tauri/src/running.rs` | `desktop/src-tauri/src/features/` | commands listed in `main.rs` |

To add something: put its messages in `format.ts`, write a feature on each side, and list it in that side's `features/index.ts`. The core checks permissions, starts and stops it, and joins several changes into one message. A new permission also needs adding to `DeskPermission` in `src/native/desk` and a switch in `src/app/desk.tsx`.

A window feature can also have a place on the first page (`home`: top, left, middle or right), a page of its own, a button in the title bar, and something drawn over everything. The window lays out whatever is listed, so none of them know about each other.

### The window

- It has its own title bar and borders, so it looks the same on every system.
- **Its look is Leaf's**: theme, accent, font, surface style (Classic, Glass, Aurora or Pastel) and wallpaper all come in `hello`, and `src/ui/Surface.tsx` paints both apps. Cards of LeafDesk's own are a `Plate` (`desktop/ui/parts/Plate.tsx`), which paints what's on them as Leaf's cards do. Use it and `useInset()` rather than a colour, or it'll be wrong in Glass.
- `desktop/metro.config.js` lists what stands in for each phone-only library.
- What can't be drawn is left out, and never takes the rest of the window along (`ui/parts/Guarded.tsx`).

**Movement** is in `ui/parts/motion.ts` (how) and `Moving.tsx` (what uses it): `Slide` for pages and what's inside them, `Glide` for anything in a column, `Over` for boxes over the window, `Moving` for the rest. What leaves is a copy, so React never waits for it. None of it runs if the computer is set to show fewer animations. Don't fade a card for long: Glass loses its blur while it's see-through.

### The windows

Every window opens the same page, and `host.window` says which it is: LeafDesk itself (`main`), the phone's screen (`screen`), or what a click on the tray icon brings up (`tray`, `src-tauri/src/tray.rs` and `ui/tray/`). That last one has At a Glance, copied text, notifications and cards, from the same features (`IN_TRAY` in `ui/features/index.ts`). It opens by the icon and goes when you click elsewhere or press Esc. Linux doesn't say when the icon is clicked, so there it's in the icon's menu.

- Each has its own copy of everything in memory. The main and tray windows both hear all the phone says, so a change in one reaches the other by way of the phone. `share` (`ui/link/shared.ts`) is for the little that doesn't.
- **What must happen once is up to the main one** (`leads`): keeping things for next time, showing notifications, and the clipboard. It's always there, even when it can't be seen.
- `shown` says whether a window can be seen. While it can't, its cards rest and it asks for nothing.

## Cards

Neither side has to know every type of card.

- **On the phone**, `src/desk/cards/kinds.ts` lists the types a computer may draw in full: all of them but `android`, as Android draws widgets itself. A type that isn't listed is sent as `by: 'words'`, with no data, and only its title and summary; LeafDesk leaves those out. New types are private until someone adds them.
- **On the computer**, `desktop/ui/features/cards/kinds.ts` picks how to draw a card: its own renderer in `DRAWN_BY`, Leaf's own card code, or else the title and summary. A card of a type this LeafDesk has never heard of ends up as the last.

An entry in the phone's list (`DeskCardKind`, `src/desk/cards/kind.ts`) can be empty, or have:

- `extra`: what the card draws from that isn't in its `data`. It's sent with the card, and `useCardExtra(id)` reads it in the window.
- `editing`: the last say over a change from a computer, before it's saved.
- `act`: something done on a card that isn't a change to its data. The window calls `act(card, action, value)`.

- `kit`: it's drawn from CardKit XML, as below.

### What only the phone knows

Some cards draw from the phone itself: your calendar, what's playing, where it is, screen time, TransTrack. Their code runs in the window as it is, on stand-ins (`desktop/shims/`) that ask the phone with `call`.

- `src/desk/calls.ts` lists every call. Each names the cards it's for and is refused unless one is on Root. Anything that does something needs `edit`.
- `changed` says which of them would answer differently now, so nothing is asked over and over.
- To let a card use something new from the phone: a line in `calls.ts`, and the stand-in that asks it.

### What cards ask the internet

News, scores, forecasts and posters are fetched by the computer, from Rust (`features/web.rs`), with nothing about you or your phone in the request. It can only reach the public internet, wherever an address or a redirect points: never this computer or the network it's on. Pictures are kept in memory for up to 12 hours.

### Adding, moving and archiving

`arrange` adds, archives, orders, groups and pins cards, and switches them off or on. The window shows it at once and puts it back if the phone says no. An archived card's data is kept on the phone, as when you archive it there.

The window shows the last card first, as Root opens at its end, unless you choose otherwise in LeafDesk's settings (`cardOrder`, `ui/features/cards/order.ts`). That's only how it's drawn: `order` and `arrange` are always Root's own, top to bottom.

**Pinned cards** come with `cards` as `pins`: which ones, in Tiles' order, and `onlyThere` if the phone shows pinned cards on Tiles alone (LeafDesk then leaves them out of its cards too). They go across the top of the first page (`ui/features/cards/Pins.tsx`), drawn by the phone's own pin code. Clicking one opens its card, unless the click is on a button of the pin's. A Leaf that sends no `pins` is too old to pin from the window, which says so.

**A full screen card** is a pane the size of a phone, over the window, because those views are made for a phone. `src/root/FullscreenPlace.tsx` is where the phone puts one, and `desktop/shims/FullscreenPlace.tsx` is LeafDesk's. `CardFrame`'s `alone` draws only the full screen view, which is how a pin opens.

### Cards from outside Leaf

Leaf's own cards are sent as their data, and Leaf's card code draws them. **Remote and app cards** are drawn from the XML their source answers with ([EXTERNAL_CARDS.md](EXTERNAL_CARDS.md)), by the same code as on the phone: `src/external/` runs in the window as it is, except for how a question gets there (`desktop/shims/carry.ts` in place of `src/external/carry.ts`) and where pictures are put (`pictureFile.ts`).

| Source | Asked |
| --- | --- |
| A server | By the computer, from Rust (`servers.rs`). If it can't be reached, through the phone |
| A server with an access key | Through the phone. The key never leaves it |
| An app | Through the phone |

- **Through the phone** is an `ask` with a card's id and the question. The phone looks up the source, address, kind, `ref` and key itself, and only passes on `render`, `page`, `more`, `options` and `event`. So a computer can't use it to reach anything else.
- **Only a server that can't be reached, or takes over 10 seconds,** is asked through the phone instead, and then for the next 10 minutes or until the computer's network changes. Any other answer (403, busy, a redirect) would be the same from there.
- **A tap keeps its id** when it's sent the second way, so a server that did hear the first one doesn't do it twice.
- The phone's copy of a card's settings and `state` is the real one. After a tap on the computer, the new `state` goes to the phone as the act `tapped`, which also marks its answer as out of date, and changed settings go as an `edit`. After a tap on the phone, the new state comes in the card's `extra`. Which page you're on is each device's own.
- An `edit` can only change `settings`, `labels`, `name`, `glance` and `assistant`, and settings only to what they can be.
- **With the phone away,** a server's card still refreshes, but taps are refused.
- Last answers are kept in the encrypted cache, but not from a server with a key.
- What a source offers, its phrases and its stored data are only asked for by the phone.

The rules for a direct request are Leaf's own (`addressProblem`, `checkStatus`, `LIMITS`): no redirects, no cookies, nothing about the computer, `http` only on your own network and only if it's allowed in Leaf.

## Connection

- The **phone listens and the computer connects**. The server is off until you turn it on in Leaf. It needs WiFi, uses a random port, and turns off when the WiFi goes or after 10 minutes with no computer connected.
- The phone is found with mDNS (`_leafdesk._tcp`, under a random name), or by typing the address Leaf shows.
- It's a WebSocket at `/pair` or `/session`. Requests with an `Origin` header (web pages) are dropped.
- Everything in it is encrypted with `Noise_IK_25519_ChaChaPoly_SHA256`, using `snow` in Rust and `noise-java` in Kotlin. There is no unencrypted or older mode to fall back to. The prologue is `leafdesk 1 pair` or `leafdesk 1 session`, so one can't be passed off as the other.
- After the handshake, each frame is one Noise message. Its first byte says what's in it:
  - `0` or `1`: up to 65,518 bytes of UTF-8 JSON; `1` means more of it follows. A whole message is at most 16 MB.
  - `2`: part of a file, as four bytes for which one (big-endian), then up to 65,514 bytes of it. These can come between the frames of a message.
- The computer sends `{"t":"ping"}` every 20 seconds and the phone answers `{"t":"pong"}`. Either side can send `{"t":"unpair"}`.

### Bluetooth

A second way to carry the same encrypted frames, for when there's no WiFi between you. Off until you switch it on in Leaf, and then it stays on: there's no service, so it works for as long as Android keeps Leaf running.

- **The phone advertises and the computer calls**, at the lowest power. The only thing in the advert is 8 bytes of service data: an HMAC-SHA256 of the quarter of an hour, keyed with the phone's public key (`DeskTag`, `nearby.rs`). Only paired computers have that key, so to anyone else it's noise that keeps changing. It proves nothing: the handshake does.
- A computer listens while a paired phone isn't connected, whether or not it has said `nearby`: you may only switch it on once the WiFi has gone. A lost WiFi connection is noticed after 20 to 40 seconds. LeafDesk never turns Bluetooth on, at either end.
- One GATT service with two characteristics: one written with a response, one that notifies. A frame has its length in front (four bytes, big-endian) and is cut into pieces that fit (`DeskStream`, `stream.rs`).
- It's a `/session`. Pairing needs WiFi.
- **Only small things.** Photos, files, videos and pictures over 40 KB are refused, and their pages say they need WiFi.
- **Moving to WiFi:** the phone sends `{"t":"wifi","address":…}` once its server is on, and the computer connects there; the new connection ends the old one. `{"t":"wifi"}` from the computer asks for that, which shows a notification on the phone. Only you can turn it on.
- Everything about who's calling is in `DeskCallers.kt`, which every way in shares. Another one is another `DeskWire` there, and another `Wire` in `channel.rs`.

### Cable

A third way, for everything WiFi can do. Off until it's switched on at both ends: Cable in Leaf, and Connect by cable in LeafDesk's settings. It needs USB debugging on the phone, and the phone to have allowed this computer.

- Leaf listens on a socket named `leafdesk` that only programs on the phone can reach (`DeskCable.kt`), not a network port. It only lets adb in, going by the caller's Android user. The computer opens it with `localabstract:leafdesk` (`features/cable.rs`), so there's no `adb forward` for other programs on the computer to find.
- Being let in proves nothing: it's a `/session` with the same handshake. Pairing needs WiFi.
- A frame has its length in front (four bytes, big-endian), as over Bluetooth, but isn't cut into pieces.
- **Used when a phone isn't connected, or only over Bluetooth**, which it takes over from. It leaves WiFi alone. LeafDesk looks every 3 seconds while that's so, and tries a phone that didn't answer again after 10.
- There's no service, as with Bluetooth: Leaf has to be running.

## Pairing

1. LeafDesk shows a QR code: `leaf://desk?v=1&k=<its public key>&s=<16 random bytes>`, both base64url. It lasts 5 minutes and works once.
2. The phone's camera app opens the link in Leaf, which **asks first** and lets you choose what the computer may do. Leaving that screen ends pairing.
3. The computer connects to `/pair`. The phone starts the handshake, since it knows the computer's key from the code, and sends `{version, secret, name}`. The computer checks the secret and answers `{name}`.
4. The phone sends `{"t":"paired"}` and both save the other's key.

From then on the computer connects to `/session` and starts the handshake. The phone answers only keys it has saved.

## Messages

From the phone:

- `hello`: what this computer may do (`may`), and Leaf's look (theme, accent, font…).
- `phone`: battery (and how it's charging, about how long until it's full, and Battery Saver), network type, ringer, Do Not Disturb and free space, on each change. Never the WiFi's name.
- `notifications`: `order` and `changed`, as for cards, newest first.
- `clip`: text copied on the phone.
- `notice`: something to tell the person at the computer.
- `sources`: where remote and app cards come from, with each server's name and picture, what those cards are called and their settings. Sent before `cards`.
- `cards`: `order` lists every card, top to bottom, and one that isn't in it is gone. `changed` holds the cards this computer doesn't have as they are now, each with its title, summary and any `extra`. `off` is the types you've switched off in Leaf.
- `reply`: the answer to an `ask`, or why there isn't one.
- `keys`: your keys for outside services, only with the `keys` permission.
- `changed`: what a card's `call` would answer differently now.
- `files`: whether you've allowed this computer to use photos and files for now.
- `result`: how an `edit`, `arrange` or `act` went. The card as it is now is always sent first.

From the computer:

- `refresh`: send everything again.
- `ask`: a question with one answer (`DeskQuestions` in `format.ts`): photos, albums, what's in a folder, part of a video, a picture, something for a card, At a Glance, or something for Leaf Assistant. `ready` asks whether photos and files are already allowed, without the phone asking you.
- `edit`: `set` and `unset` for one card's data, with the stamp it was made on top of (`base`) and what those fields held then (`was`).
- `arrange`: a change to which cards there are, or where.
- `act`: something done on a card that isn't a change to its data.
- `answer`: dismiss a notification, reply to it, or press one of its buttons.
- `clip`: text copied on the computer.
- `screen`: the phone's screen (`view` is `phone`) or a desktop on it (`desktop`) is open there now, or neither (null). Only so Leaf can show it: that connection isn't Leaf's.

### On the phone's At a Glance

Leaf shows what LeafDesk is up to (`src/glance/desk.ts`, a source you can switch off): who's connected, files on their way, text copied on the computer (for ten minutes, and hidden if it looks like a password), and the last thing each computer did, for a minute. A feature says what a computer did with `deskDid` in `src/desk/activity.ts`; what's done with photos and files comes from the native side as `onDoing` and `onMoving`. None of it's saved, and none of it goes to a computer.

### At a Glance

LeafDesk asks for it (`glance`) once a minute, and when something changes, but only while a window that shows it can be seen. The phone puts it together then, from the same sources as on Tiles and with what you've switched off left out (`src/desk/features/readGlance.ts`). It asks nothing of the internet for this. Messages, missed calls, parcels and other apps aren't in it, since LeafDesk has those as notifications. Codes, live notifications and what's playing need the `notifications` permission. Dismissing one, which needs `edit`, takes it off the phone's too.

### Dragging photos and files

`ui/features/transfers/drag.ts` does all of it, for anything of the phone's: what's dragged says what it is (`Load`), and what letting go over a place in LeafDesk does.

- **Out of the window**, the file is brought to Downloads/LeafDesk/Copied, then the system takes over the drag (`drag_files`, with the `drag` crate), so any app can have it. It's asked for once the mouse has left the window, so a big one has to be held until it's here. Dropping it back on LeafDesk does nothing.
- **Onto an album**, a photo is copied there (`addToAlbum`), as an album is only a folder. It needs `organise` as well as `photos`.
- **Onto a folder**, files and folders are moved, or copied with Ctrl held (`change`).

### Apps

`apps` gives your apps with their names and icons, your pinned tiles and folders, and the drawers on Tiles, for any paired computer. Apps you've hidden aren't in it, nor are shortcuts. LeafDesk asks when it shows them and when the phone says `apps` changed, and keeps none of it. Icons are asked for with `image`, though not over Bluetooth, where there'd be too many. An app opens on the phone's screen or the desktop view, by scrcpy, or on the phone itself with `openApp`, which needs `edit` and is the only way for a web app. The Phone page (`ui/features/apps/PhonePage.tsx`) has all of them, with your pinned tiles and drawers to narrow them down, and a button each for the phone and desktop views. The first page has the pinned ones, except in a narrow window.

## Files

Moving a file is between the Rust core and the phone's native code. It never passes through the window, or JS on the phone. The computer picks each transfer's `id`, and everything about it carries that id.

| From the phone to the computer | From the computer to the phone |
| --- | --- |
| Computer: `get` with `photo` or `path` | Computer: `put` with `name`, `size` and maybe `folder` |
| Phone: `put` with `name` and `size` | Phone: `go` |
| Phone: the pieces, then `done` | Computer: the pieces, then `done` |
| Computer: `saved` | Phone: `saved` |

- Whoever is receiving sends `got` with the bytes written so far, every 256 KB. No more than 2 MB is ever sent beyond that.
- Either side can `stop`, and the phone says why. So does 60 seconds of silence, or losing the connection. Nothing picks up where it left off.
- Half a file is kept under a hidden name and deleted if it's stopped. It gets its real name once it's all there, and never replaces another file: the new one becomes `name (1)`.
- Names from the other side are cleaned first. On the phone, a path that leads out of its shared storage is refused, links included.
- The window can't name a file on the computer. You choose them in the system's own dialog or drop them on the window, and what comes from the phone goes to `Downloads/LeafDesk`. What you chose to copy goes to `Copied` in there and onto the clipboard, and is never deleted, as a video editor goes on using a file from where it was. LeafDesk's own settings (`link/prefs.ts`) say which of the two is the usual one.
- `modules/desk-module`: `DeskTransfers.kt` moves files, `DeskFolder.kt` and `DeskPhotos.kt` are where they come from, and `DeskShare.kt` joins those up and checks permissions. On the computer it's `core/src/transfers.rs`.

### Changing files

`change` makes folders, renames, moves, copies and deletes, with the `organise` permission as well as `files` (off until you allow it on the phone). `DeskFolder.kt` does it: only within shared storage, never the whole of it or `Android` itself, and nothing is ever replaced (a taken name gets a number; a rename to one is refused). All of a request's paths are checked before any is touched. Android has no bin for files, so what's deleted is gone, and LeafDesk asks first. In the window, what's cut or copied is held in `files/change.ts` until you go to another window; pasting without that sends the files on the computer's clipboard.

### Playing and showing

Pictures and videos have addresses of LeafDesk's own (`leaf://localhost/…`, `scheme.rs`). The player asks for a video a part at a time, and so does LeafDesk (`part`), so it plays while it's still on the phone and nothing is saved. Whether it can play depends on the system: HEVC, which many phones record in, often needs a codec on Windows. Copying the video always works.

## Leaf Assistant

Ctrl+K (or ⌘K), or the sparkle in the title bar. The question goes to the phone (`say`) and is answered there, where your cards and its model are. An answer may offer to do something; `accept` does it, once, and needs `edit`.

## The phone's screen

This has nothing to do with the connection above. It goes through Android's own debugging (adb), over WiFi or a cable, which you switch on and allow on the phone. Leaf's only part is opening those settings when LeafDesk asks (the question `setting`), while Leaf is in front.

- `desktop/mirror` is a crate of its own. It talks to adb's server on this computer by adb's protocol, and to scrcpy's server on the phone. If no adb is running, it starts the one that comes with LeafDesk and stops it again when LeafDesk quits; one that was there already is shared and left alone. adb keeps its key where it always does (`~/.android`), so other adb programs run by you can reach the phone too.
- `desktop/tools/get-adb.mjs` gets adb and scrcpy's server from scrcpy's release, for the system that's being built for, and only takes them if their SHA-256 is right. How scrcpy's server is spoken to changes from version to version: the version there and in `mirror/src/screen.rs` go together. `src-tauri/tools/NOTICE.txt` has the licence, and goes in the app.
- The window is `desktop/ui/screen`, opened by `src-tauri/src/features/screen.rs`. Every window opens the same page, and `host.window` says which it is. The picture is H.264, played by the web view's own WebCodecs. Windows' has that; on Linux it takes GStreamer's.
- **Desktop view** is the same window with scrcpy's `new_display`: another screen on the phone, that only the computer sees. What's on it is up to the phone. Samsung's shows DeX (reported for One UI 8), Android 17 is asked for its own desktop (`vd_desktop_mode`), and some phones show nothing until an app is opened on it, which the window says after a while (`ui/screen/OpenApp.tsx`; scrcpy finds the app by name and only answers in its log, which `Control::open_app` reads). It's as big as the window and follows it (`ui/screen/desktop.ts`), the mouse is a mouse there rather than a finger, and the phone is kept awake. It's a separate screen that Android never locks, so there's no Unlock, Power or Turn it. `Area::Screen` guards both.
- Unlocking: LeafDesk asks the phone how it's locked, swipes, and types the PIN as keys down the same line as the mouse. It's never in a command, where others on the phone could read it, or in a log. One press is one try, and Enter is only sent if the PIN alone didn't open it.
- A PIN is remembered only if you ask, and only once it has worked. It's in the system's keychain and never in the plain file (`pins.rs`), can't be read back by a window, and goes when it's wrong, when you forget it, when the phone is unpaired or when you stop using the keychain.
- To try it without a phone: `cargo run -p leafdesk-mirror --example pretend 15037`, then LeafDesk with `ANDROID_ADB_SERVER_PORT=15037`.

**Unlocking.** The window asks for the PIN by itself when it opens on a locked phone (`screen_locked`), and has a button for it after that. The PIN is typed as keys on the phone's own screen. A desktop's keys don't go there, so for a desktop the phone's own screen is opened too, only while it's typed. A wrong PIN is counted and never retried by itself, and a remembered one that's wrong is forgotten. Changing the remembered one (`check`) locks the phone first and tries the new one, so only one that works replaces the old; the PIN on the phone itself is never changed.

## Permissions

Every paired computer sees cards and phone status. The rest is switched on for each computer in Leaf, and the phone checks it on every message:

| `may` | Allows | When pairing |
| --- | --- | --- |
| `edit` | Changing, adding, moving and archiving cards, and doing things on them. A tap on a remote or app card too, and what Leaf Assistant offers to do | On |
| `notifications` | Seeing, dismissing and replying to notifications | Off |
| `clipboard` | Sharing copied text, both ways | Off |
| `keys` | Having your keys for services, for cards that need one | Off |
| `photos` | Seeing and copying photos and videos | Off |
| `files` | Looking through files, copying them and adding more. Not changing or deleting | Off |
| `organise` | Renaming, moving, copying and deleting files, and making folders. Only along with `files` | Off |

Photos and files also need a yes on the phone each time LeafDesk is turned on, unless you choose **Always allow** for that computer, on the phone. The first time a computer asks for either, it's refused and the phone shows a notification that leads to the question. Once you've said no, the computer can't ask again; you can change your mind on the LeafDesk screen. Leaf also needs Android's access to all files.

Rules:

- Cards that only work on the phone are sent as a title and a one-line summary, never their data. So are types not listed in `src/desk/cards/kinds.ts`.
- The phone decides. If the card's stamp has moved on **and** the changed fields no longer hold what they did, it changes nothing and answers `clash`. LeafDesk then asks "What do you want to keep?". Nothing is merged.
- Alarms belong to the phone. It ignores alarm ids from a computer, and sets or cancels its own to fit the change.
- While disconnected, LeafDesk only accepts ticking tasks, and sends those when the phone is back. They are lost if LeafDesk is closed first.
- Folding a card on the computer stays on the computer.
- Android only lets Leaf see what's copied while Leaf is in front, so that's when copies on the phone are sent. Copies on the computer go straight away.
- Copies marked as secret (by a password manager, say) aren't sent, from either side. Neither is anything over 100,000 characters.
- Notifications, photos and lists of files are kept in memory only, and dropped when the connection ends.
- LeafDesk only asks the internet for what cards show. It has no servers of its own.
- Links open in the computer's browser. The window asks Rust to do it, and only web pages can be opened.

## Where keys and cards are kept

- Phone: its key is encrypted by a key in the Android Keystore.
- Computer: its key and the cache's key are in the system keychain. If that can't be opened, LeafDesk says so and doesn't run. Someone may keep them in a plain file instead (`unprotected-keys.json`): only after typing that they accept the risks, which Rust checks, and it can be undone (`secrets.rs`). `phones.json` holds phones' names and public keys. The last cards from each phone are encrypted with XChaCha20-Poly1305 and deleted when it's unpaired.
- **Keys for services** (Settings → Connections) are kept by the computer in the same place as its own. Rust takes them out of the phone's message, so the window only gets a stand-in for each, which becomes the key in a request to that service and no other (`service_keys.rs`). They're deleted when you unpair or turn the permission off, or when the computer next connects after that. A computer that's been tampered with could still have kept one, so change the key with the service if you're worried.
- **Card servers' access keys** never leave the phone.

This hasn't had an independent security review.

## Locks

What you choose in LeafDesk's settings needs Windows Hello: opening LeafDesk, photos, files. `locks.rs` holds them and refuses what's locked, so nothing locked is even asked of the phone; the window only shows it. With LeafDesk itself locked, its keys aren't read and nothing connects until you've unlocked it. Photos and files lock after 10 minutes without use, everything once neither LeafDesk nor its tray window can be seen. Changing a lock asks Windows Hello too. `hello.rs` is the only part that's about Windows: another system's way goes there. It keeps out people at the computer, not programs that run as you.

## Working on it

```bash
cd desktop
bun run ui             # the window in a browser, with a made-up phone (window.samplePhone plays its part)
bun run typecheck
cargo test             # the core
bun run app            # the real app
cargo run -p leafdesk-core --example desk -- <folder> [address:port]   # no window: a pairing link and raw messages
```

Leaf's `bun run typecheck` doesn't cover `desktop/`.
