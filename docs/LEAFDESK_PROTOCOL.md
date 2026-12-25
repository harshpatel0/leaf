# How Leaf and LeafDesk talk

What the code does today. The plan, and why things are this way, is in [LEAFDESK.md](LEAFDESK.md).

| Part | Where |
| --- | --- |
| Phone: server, pairing, keys | `modules/desk-module/` (Kotlin) |
| Phone: which cards to send, and making changes | `src/desk/`, screen in `src/app/desk.tsx` |
| Computer: finding the phone, pairing, connection, encrypted cache | `desktop/core/` (Rust) |
| Computer: window, keychain | `desktop/src-tauri/` |
| Computer: what's in the window (Leaf's own card code, through react-native-web) | `desktop/ui/`, stand-ins for phone-only libraries in `desktop/shims/` |

The message types are in `src/desk/format.ts`, which both sides import.

## Connection

- The **phone listens and the computer connects**. The server is off until you turn it on in Leaf. It needs WiFi, uses a random port, and turns off when the WiFi goes or after 10 minutes with no computer connected.
- The phone is found with mDNS (`_leafdesk._tcp`, under a random name), or by typing the address Leaf shows.
- It's a WebSocket at `/pair` or `/session`. Requests with an `Origin` header (web pages) are dropped.
- Everything in it is encrypted with `Noise_IK_25519_ChaChaPoly_SHA256`, using `snow` in Rust and `noise-java` in Kotlin. There is no unencrypted or older mode to fall back to. The prologue is `leafdesk 1 pair` or `leafdesk 1 session`, so one can't be passed off as the other.
- After the handshake, each frame is one Noise message: a byte (`1` more follows, `0` last), then up to 65,518 bytes of UTF-8 JSON. A whole message is at most 16 MB.
- The computer sends `{"t":"ping"}` every 20 seconds and the phone answers `{"t":"pong"}`. Either side can send `{"t":"unpair"}`.

## Pairing

1. LeafDesk shows a QR code: `leaf://desk?v=1&k=<its public key>&s=<16 random bytes>`, both base64url. It lasts 5 minutes and works once.
2. The phone's camera app opens the link in Leaf, which **asks first** and lets you choose whether the computer may change cards. Leaving that screen ends pairing.
3. The computer connects to `/pair`. The phone starts the handshake, since it knows the computer's key from the code, and sends `{version, secret, name}`. The computer checks the secret and answers `{name}`.
4. The phone sends `{"t":"paired"}` and both save the other's key.

From then on the computer connects to `/session` and starts the handshake. The phone answers only keys it has saved.

## Messages

From the phone:

- `hello`: whether this computer may change cards, and Leaf's look (theme, accent, font…).
- `cards`: `order` lists every card, top to bottom, and one that isn't in it is gone. `changed` holds the cards this computer doesn't have as they are now.
- `result`: how a change went. The card as it is now is always sent first.

From the computer:

- `refresh`: send everything again.
- `edit`: `set` and `unset` for one card's data, with the stamp it was made on top of (`base`) and what those fields held then (`was`).

Rules:

- Cards that only work on the phone are sent as a title and a one-line summary, never their data. The list is `PHONE_ONLY` in `src/desk/applyEdit.ts`.
- The phone decides. If the card's stamp has moved on **and** the changed fields no longer hold what they did, it changes nothing and answers `clash`. LeafDesk then asks "What do you want to keep?". Nothing is merged.
- Alarms belong to the phone. It ignores alarm ids from a computer, and sets or cancels its own to fit the change.
- While disconnected, LeafDesk only accepts ticking tasks, and sends those when the phone is back. They are lost if LeafDesk is closed first.
- Adding, moving and deleting cards happens on the phone. Folding a card on the computer stays on the computer.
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
