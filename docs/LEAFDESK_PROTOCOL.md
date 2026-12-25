# How Leaf and LeafDesk talk

What the code does today. The plan, and why things are this way, is in [LEAFDESK.md](LEAFDESK.md).

| Part | Where |
| --- | --- |
| Phone: server, pairing, keys | `modules/desk-module/` (Kotlin) |
| Phone: which cards to send, and making changes | `src/desk/`, screen in `src/app/desk.tsx` |
| Computer: finding the phone, pairing, connection, encrypted cache | `desktop/core/` (Rust) |
| Computer: window, tray, popups, clipboard, keychain | `desktop/src-tauri/` |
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

## Cards

Neither side has to know every type of card.

- **On the phone**, `src/desk/cards/kinds.ts` lists the types a computer may draw in full. A type that isn't listed is sent with `full: false`, no data, and only its title and summary. New types are private until someone adds them.
- **On the computer**, `desktop/ui/features/cards/kinds.ts` picks how to draw a card: its own renderer in `DRAWN_BY`, Leaf's own card code, or else the title and summary. A card of a type this LeafDesk has never heard of ends up as the last.

An entry in the phone's list (`DeskCardKind`, `src/desk/cards/kind.ts`) can be empty, or have:

- `extra`: what the card draws from that isn't in its `data`. It's sent with the card, and `useCardExtra(id)` reads it in the window.
- `editing`: the last say over a change from a computer, before it's saved.
- `act`: something done on a card that isn't a change to its data. The window calls `act(card, action, value)`.

### Joining up custom cards

The `external-cards` branch adds two types, `remote` and `app`. Until they're given a kind they show as a title and summary, which is safe. To show them in full:

1. Add both to `KINDS`, with a kind of their own in `src/desk/cards/`.
2. `extra`: `read` gives the card's answer from `src/external/answers.ts` (`answerFor`), and `watch` follows that store, which will have to export a way to subscribe. Send only what's drawn: the answer, when it came, and what went wrong. **Never** anything from `keys.ts`.
3. `act`: turn `action` and `value` into an event with `newEvent` and pass it to `askFor`. The phone asks the source; the computer never does.
4. Pictures come from the source too, so the phone has to fetch and send them. Nothing does that yet.
5. In the window, draw them with a renderer in `DRAWN_BY` that gives `useCardExtra(id)` to Leaf's `CardParts` (`src/external/Parts.tsx`).

Three things to decide then:

- A full card's whole `data` is sent, and for these that includes the source's id, `ref` and settings. If a setting can be private, `forDesk` in `src/desk/features/cards.ts` needs a way for a kind to choose what goes.
- Leaf doesn't save answers from sources with an access key. LeafDesk keeps the last cards, encrypted, so those should be left out of what it keeps.
- `edit` changes `data` directly. These cards should refuse it unless a setting is meant to be changed from a computer.

## Connection

- The **phone listens and the computer connects**. The server is off until you turn it on in Leaf. It needs WiFi, uses a random port, and turns off when the WiFi goes or after 10 minutes with no computer connected.
- The phone is found with mDNS (`_leafdesk._tcp`, under a random name), or by typing the address Leaf shows.
- It's a WebSocket at `/pair` or `/session`. Requests with an `Origin` header (web pages) are dropped.
- Everything in it is encrypted with `Noise_IK_25519_ChaChaPoly_SHA256`, using `snow` in Rust and `noise-java` in Kotlin. There is no unencrypted or older mode to fall back to. The prologue is `leafdesk 1 pair` or `leafdesk 1 session`, so one can't be passed off as the other.
- After the handshake, each frame is one Noise message. Its first byte says what's in it:
  - `0` or `1`: up to 65,518 bytes of UTF-8 JSON; `1` means more of it follows. A whole message is at most 16 MB.
  - `2`: part of a file, as four bytes for which one (big-endian), then up to 65,514 bytes of it. These can come between the frames of a message.
- The computer sends `{"t":"ping"}` every 20 seconds and the phone answers `{"t":"pong"}`. Either side can send `{"t":"unpair"}`.

## Pairing

1. LeafDesk shows a QR code: `leaf://desk?v=1&k=<its public key>&s=<16 random bytes>`, both base64url. It lasts 5 minutes and works once.
2. The phone's camera app opens the link in Leaf, which **asks first** and lets you choose what the computer may do. Leaving that screen ends pairing.
3. The computer connects to `/pair`. The phone starts the handshake, since it knows the computer's key from the code, and sends `{version, secret, name}`. The computer checks the secret and answers `{name}`.
4. The phone sends `{"t":"paired"}` and both save the other's key.

From then on the computer connects to `/session` and starts the handshake. The phone answers only keys it has saved.

## Messages

From the phone:

- `hello`: what this computer may do (`may`), and Leaf's look (theme, accent, font…).
- `phone`: battery, network type, ringer, Do Not Disturb and free space, on each change. Never the WiFi's name.
- `notifications`: `order` and `changed`, as for cards, newest first.
- `clip`: text copied on the phone.
- `notice`: something to tell the person at the computer.
- `cards`: `order` lists every card, top to bottom, and one that isn't in it is gone. `changed` holds the cards this computer doesn't have as they are now, each with its title, summary and any `extra`.
- `reply`: the answer to an `ask`, or why there isn't one.
- `files`: whether you've allowed this computer to use photos and files for now.
- `result`: how an `edit` or `act` went. The card as it is now is always sent first.

From the computer:

- `refresh`: send everything again.
- `ask`: a question with one answer (`DeskQuestions` in `format.ts`): a page of photos, a small picture of one, or what's in a folder.
- `edit`: `set` and `unset` for one card's data, with the stamp it was made on top of (`base`) and what those fields held then (`was`).
- `act`: something done on a card that isn't a change to its data.
- `answer`: dismiss a notification, reply to it, or press one of its buttons.
- `clip`: text copied on the computer.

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
- The window can't name a file on the computer. You choose them in the system's own dialog or drop them on the window, and what comes from the phone goes to Downloads.
- `modules/desk-module`: `DeskTransfers.kt` moves files, `DeskFolder.kt` and `DeskPhotos.kt` are where they come from, and `DeskShare.kt` joins those up and checks permissions. On the computer it's `core/src/transfers.rs`.

## Permissions

Every paired computer sees cards and phone status. The rest is switched on for each computer in Leaf, and the phone checks it on every message:

| `may` | Allows | When pairing |
| --- | --- | --- |
| `edit` | Changing cards, and doing things on them | On |
| `notifications` | Seeing, dismissing and replying to notifications | Off |
| `clipboard` | Sharing copied text, both ways | Off |
| `photos` | Seeing and copying photos and videos | Off |
| `files` | Looking through files, copying them and adding more. Not changing or deleting | Off |

Photos and files also need a yes on the phone each time LeafDesk is turned on. The first time a computer asks for either, it's refused and the phone shows a notification that leads to the question. Once you've said no, the computer can't ask again; you can change your mind on the LeafDesk screen. Leaf also needs Android's access to all files.

Rules:

- Cards that only work on the phone are sent as a title and a one-line summary, never their data. So are types not listed in `src/desk/cards/kinds.ts`.
- The phone decides. If the card's stamp has moved on **and** the changed fields no longer hold what they did, it changes nothing and answers `clash`. LeafDesk then asks "What do you want to keep?". Nothing is merged.
- Alarms belong to the phone. It ignores alarm ids from a computer, and sets or cancels its own to fit the change.
- While disconnected, LeafDesk only accepts ticking tasks, and sends those when the phone is back. They are lost if LeafDesk is closed first.
- Adding, moving and deleting cards happens on the phone. Folding a card on the computer stays on the computer.
- Android only lets Leaf see what's copied while Leaf is in front, so that's when copies on the phone are sent. Copies on the computer go straight away.
- Copies marked as secret (by a password manager, say) aren't sent, from either side. Neither is anything over 100,000 characters.
- Notifications, photos and lists of files are kept in memory only, and dropped when the connection ends.
- LeafDesk makes no requests to the internet. A card that needs one shows what the phone last fetched.

## Where keys and cards are kept

- Phone: its key is encrypted by a key in the Android Keystore.
- Computer: its key and the cache's key are in the system keychain. If that can't be opened, LeafDesk doesn't run. `phones.json` holds phones' names and public keys. The last cards from each phone are encrypted with XChaCha20-Poly1305 and deleted when it's unpaired.

This hasn't had an independent security review.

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
