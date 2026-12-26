# LeafDesk plan

A desktop companion for Leaf, modelled on Blloc's BllocDesk.

**Status, 26 December 2026: built, and part of Leaf 2.0.0.** What's left is in [LEAFDESK_NOTES.md](LEAFDESK_NOTES.md). This is the plan as it was. What the code does is in [LEAFDESK_PROTOCOL.md](LEAFDESK_PROTOCOL.md), which is right where the two differ.

- **Built, over WiFi or a USB cable, and Bluetooth for small things:** pairing, cards, notifications, clipboard, phone status, photos and albums, playing videos, a file explorer, Leaf Assistant, and Leaf's look with its wallpaper.
- **Bluetooth differs from the plan:** the phone advertises, under a name that keeps changing, and the computer listens. Windows, macOS and Linux can all do that half. Android waking Leaf when a computer is near (CompanionDeviceManager) isn't built.
- **WiFi Direct was added after the plan**, from Windows, for what's too much for Bluetooth.
- **USB differs from the plan:** Leaf listens on a local socket only adb may use, so there's no port on 127.0.0.1 and no forwarding. LeafDesk doesn't start Leaf by adb; it has to be running.
- **Installing Leaf** became an app of its own, [Leaf Installer](LEAF_INSTALLER.md).
- **Not built:** trusted networks, and the connection log.

Explored 2026-09-30, with decisions added 2026-10-03 and 2026-10-05. Exported 2026-12-25 from the planning notes. Where a later decision replaced an earlier one, the later one is in the main text and the earlier one is listed under [Superseded and rejected](#superseded-and-rejected). Technical claims here (versions, file counts, platform behaviour) date from early October 2026, so check them before relying on them.

## 1. Framing

- Trust and security are the core of everything.
- LeafDesk is a full Windows companion (Windows is first-class).
- Platforms: Windows, Mac and Linux, built with Tauri.
- Priority: it was first a "might explore it later" nice-to-have, with advice to hold off or try something smaller first. As of 2026-10-05 the backlog (notes, reminders, lyrics), the perf regression and the Leaf Assistant batch were reported done, so nothing blocks LeafDesk.
- Versioning (2026-10-07): 2.0 is reserved for LeafDesk. Leaf's history may be renumbered so that 1.0 is the full, final vision of the launcher. Neither is decided or started.

## 2. Features wanted

- Photo viewing
- Sending files
- Clipboard sync
- Notes and todos
- Offering to install Leaf on the phone
- Screen mirroring
- Launching apps on the phone
- Unlocking the phone
- Pinned cards, apps as folders, pinned apps and app drawers, as Leaf shows them
- Leaf Assistant requests
- Phone status (battery, network and so on)
- The phone's wallpaper

## 3. Repo and code sharing

- **Monorepo.** The launcher stays at the repo root. Add `desktop/` as a Bun workspace later (not created yet).
- Desktop imports from `../src` through Metro `watchFolders` and a tsconfig alias.
- Do not move `src/` into `packages/` (it would disrupt `android/` and the remote build server). Extract a shared package only if needed.

## 4. UI

### Framework

- Cards render on desktop by **reusing the React Native card code through react-native-web**. The LeafDesk UI is an Expo web static export inside Tauri.
- The Rust side handles adb, scrcpy, the keychain and the transports.
- Needs: a data-source layer so cards read synced data on desktop instead of native modules; checks on blur, animation and Skia on web; reading the docs for the Expo SDK version and web first.
- Test a couple of cards early.

### Layout

- Mostly the same UI as the phone: the pager with Root, Tiles and Drawer, "this app styled".
- Extra desktop-only options go on the middle screen (Tiles).
- Shows pinned cards, apps as folders, pinned apps and app drawers as Leaf does.
- Pinned apps render together with the drawer. Tapping one launches it in the scrcpy mirror. This works only when scrcpy/adb is set up; otherwise the app is shown but disabled with a hint.
- The phone is the source of truth for layout (desktop is read-only for layout at first).
- No drag and drop on desktop at first.
- Layout JSON is small (fine over BLE). App icons are large: send once over HTTP or USB and cache by hash.
- The frontend scope estimate has gone up with card reuse and the assistant.

### Code reuse (survey of 2026-10-03)

- Expo 57, React Native 0.86.
- 26 widgets. Only 26 files in `root/`, `ui/` and `components/` touch `src/native/*`: transit 7, notifications 6, shortcuts 4, iconpack 3, apps 3, widgets 2, usage 1.
- Persistence goes only through `src/data/storage.ts` (MMKV).
- 1 file uses blur/glass.
- Plan: `.web.ts` shims for `native/*` and storage (Metro resolves them automatically), reading synced phone data.
- Phone-only cards (AndroidWidget, GPS navigation, ScreenTime, anything tied to notifications or shortcuts) show the NoWidget placeholder on desktop.
- Blur on web uses real CSS `backdrop-filter`, so no expo-blur work is needed.

### Wallpaper

- Visual differences on web are acceptable.
- The phone downsizes the home wallpaper to about 1080p JPEG or WebP (a few hundred KB; even BLE can carry it as a one-time background transfer).
- The phone sends a wallpaper id/hash in the sync hello. Desktop fetches only on change and caches it, encrypted with a keychain-derived key.
- If the fetch fails, use the cached copy silently.
- If there is no cache, render Focus or Sun mode, with an overflow-menu item "Can't retrieve wallpapers from the device" whose hover text gives the reason (permission denied, live wallpaper, or no fast transport).
- The phone can read its wallpaper, **except when Leaf's background is set to see-through**. Then render Focus mode, with the hover reason "background is set to see-through". No need to verify this on the phone.
- Live wallpapers are a static snapshot at best.

## 5. Data and editing

### Widget data (Option A)

- The phone fetches and forwards results to the desktop. No duplicate fetch code, and only one device hits Transperth and other services.
- **Decided 2026-12-25, for cards from outside Leaf:** LeafDesk asks their servers itself, and goes through the phone when it can't. App cards always go through the phone. Leaf's own cards still work as above, and are sent as data. See [LEAFDESK_PROTOCOL.md](LEAFDESK_PROTOCOL.md#cards-from-outside-leaf).
- For Leaf's own cards, per-card fetching directly from the desktop may be added later if wanted. It would need the Tauri HTTP plugin because of CORS.

### Caching

- Cache aggressively (layout, icons, wallpaper, last-known card data and status) whenever fetched over HTTP or USB, since most day-to-day traffic is BLE, which is small and slow.
- Desktop shows cached data instantly and marks it stale.

### Editing

- **All cards are editable and interactive on desktop.**
- The phone stays the authority: desktop sends (card id, patch, base stamp), the phone applies it and rebroadcasts.
- The base stamp lets the phone detect a stale base.
- Editing needs a per-paired-computer "can edit" scope, separate from view-only.

### Offline

- Cached data can be viewed offline.
- **No edits while disconnected**, except very basic ones, which are small and queued (for example ticking a todo).
- Conflicts are never merged automatically. On reconnect, if the phone's version changed too, show both and ask "What do you want to keep?"

## 6. Transports

One message format across all transports.

| Priority | Transport | Used for |
| --- | --- | --- |
| 1 | USB, when connected | Everything |
| 2 | HTTP/WebSocket on a trusted network | Big transfers (photos, files) |
| 3 | BLE (the default and most common fallback) | Small sync (notes, todos, clipboard text, status) and the wake-up signal |

- The phone's HTTP server is started on demand and stopped after a timeout, to save battery.
- Keep the phone server API-first (JSON and file endpoints).
- BLE-only fallback on public networks (client isolation). Big transfers wait for a trusted network or USB; small sync stays on BLE.
- Build order: HTTP and QR first, BLE after.
- LeafDesk **never** turns on the phone's hotspot or any other radio (battery drain), and has no hotspot trust option.

### USB

- Through `adb forward` / `reverse`.
- The phone server binds to 127.0.0.1 only.
- LeafDesk starts Leaf's service with an adb command (no BLE wake needed).
- Still needs the same Noise handshake and encrypted frames, because other apps on the phone and other desktop processes can reach the loopback port.
- Needs USB debugging (users who want install or mirroring already need it). Skip AOA (Android Open Accessory).

### Waking the phone

- Use **CompanionDeviceManager (CDM) presence observing** instead of a permanent background service ("hey I'm here, wanna talk").
- CDM wakes the phone when it sees the desktop's BLE advertisement, so the **desktop must advertise**, not scan for an advertising phone.
- To clarify: the wording agreed was "desktop actively seeks out". Confirm this means the desktop announcing itself.

## 7. Security

### Pairing

- QR code is the single pairing method. USB pairing with a confirmation code is maybe later.
- The QR carries the desktop's public key and a one-time secret, **not** a raw symmetric key.
- Pairing is only possible while "Pair a computer" is open on the phone, so strangers never get prompts.
- The extra Android CDM association dialog is acceptable. Leaf shows a prompt first, along the lines of "In the next prompt, allow Android to connect Leaf to LeafDesk".
- "Paired computers" list on both sides for unpairing.

### Encryption

- Noise protocol (IK pattern) for per-session keys with forward secrecy. Rust `snow` on desktop, a Kotlin Noise library on the phone. Do not roll our own crypto.
- **Noise-encrypted frames are mandatory on every transport**, with no downgrade path.
- Frames use AEAD, counter nonces and replay protection.
- The condition on this: no friction reading data. It is fine that only our app can read the stream.
- v1 is Noise over plain HTTP/WebSocket.
- Later, optionally, add pinned self-signed-certificate TLS as an extra layer (fingerprint in the QR; the desktop client is our own Rust code). If TLS fails, continue on Noise alone and never ask the user.

### Keys at rest

- Desktop: OS keychain. A plain file is possible instead, never recommended, and only after the user has typed that they accept the risks (changed 2026-12-25; it was "no fallback").
- Phone: Android Keystore.

### Exposure

- HTTP must not be broadcast in public spaces.
- The HTTP server is off by default, started only after an authenticated BLE request from a paired desktop (or by adb over USB), on a random port, silent to unauthenticated requests, with an idle timeout.
- Earlier preference was for the desktop to advertise and the phone to scan, so the phone is not discoverable (now done through CDM). Otherwise use rotating identifiers derived from the shared key. See the address spike below for the tension here.

### Trust model

Computer trust and network trust are separate.

- **Computer trust:** the paired key from the QR code.
- **Network trust:** stored trusted BSSIDs, each labelled with its SSID. Mesh and dual-band networks mean several BSSIDs per network.
- HTTP stays off on an unknown BSSID. A paired computer's request there shows "Do you trust this computer?" with:
  - One-time trust (this session only)
  - Full-time trust (adds the BSSID)
  - Turn off LeafDesk
- Timeout or dismiss means deny.
- The prompt includes a public-space warning, and Allow requires an unlocked phone.
- BSSID is a convenience gate and can be spoofed. It is not a security boundary.
- Reading the BSSID needs location permission (and location turned on), and the background rules are stricter. Check Leaf's existing location permission.

### Hardening list

- One handshake and frame format for BLE, HTTP and USB
- QR as the single pairing method
- Scoped permissions per paired computer (view, edit, and a separate scope for SSID/BSSID/location-like fields)
- On-phone confirmation for install, unlock and file access
- Rate limiting
- Connection log
- Version negotiation
- Replay protection
- A written threat model
- An independent crypto review before release (don't promise "very secure" without it)

## 8. Features in detail

### Screen mirroring

- scrcpy and adb bundled (Apache 2.0) and launched by LeafDesk, with no phone-side code. Needs USB or wireless debugging on the phone.
- LeafDesk is its **own client of `scrcpy-server`**: a WebCodecs canvas in a detachable Tauri window, with hardware-button controls, styled our way. It does not use the scrcpy window.
- Prior art: Tango / `@yume-chan/scrcpy`.
- Check WebCodecs support in WebKitGTK on Linux.

### Launching apps

- `adb am start`, with Leaf sending its app list. Cards and tiles send the package name to the phone (or use Shizuku).

### Unlocking

- Verified working on the phone on 2026-10-03: wake (keyevent 224), swipe, `input text <pin>`, Enter.
- Prompt for the PIN when unlock is needed, with an optional "remember" in the OS keychain (Windows Credential Manager, macOS Keychain, Linux Secret Service; Rust `keyring` crate).
- **Without a secure store** hide "remember" and ask each time (held in memory only, cleared afterwards).
- One attempt only, because of lockout risk.
- Never log the PIN, and never write it into notes or project files.

### Installing Leaf

- Through bundled adb.
- Needs a proper release key first (see section 10).

### Phone status sync

- Battery (level, charging), network (type, signal, and Wi-Fi name only if allowed), and similar device information (storage, volume/Do Not Disturb, ringer and so on; list to be finalised).
- Small, BLE-friendly, pushed on change.
- Treat SSID, BSSID and location-like fields as sensitive, with a separate per-paired-computer scope.

### Leaf Assistant

- LeafDesk sends the request to the phone (BLE by default; any transport works).
- The on-device assistant answers, and the phone forwards back a small structured result (text, show card, or jump to card).
- No desktop fallback. Never generative.

## 9. Phone side

- A new native module: local server, pairing and service.
- BLE GATT server (custom Kotlin).
- CompanionDeviceManager association and presence observing.
- Android Keystore for keys.

### Battery (a hard requirement)

- No always-on service.
- No phone-side scanning of our own (CDM and the system do it).
- HTTP only on demand, with an idle timeout.
- No radios turned on by LeafDesk.
- Set a battery budget and measure it (`dumpsys batterystats`) as a release gate.

## 10. Signing key

- The plan calls for moving off the debug key to a proper release key, early. Switching keys forces an uninstall, which loses data. The keystore must be backed up outside the repo.
- **Update since that decision:** an existing Android signing key was identified on 2026-10-04, and the build server was given support for signing with it. At that time this was not yet committed or tested on the build PC. Check the current state.

## 11. Risks and spikes

First suggested spike: a tiny phone server pinged from the desktop app.

| Item | Question |
| --- | --- |
| BLE GATT server | Custom Kotlin needed on the phone |
| Desktop BLE | `btleplug` (Linux needs BlueZ); confirm it can also advertise |
| BLE address | Is there a stable address when advertising from Windows, Mac and Linux? CDM matches by address, and rotating private addresses break it. API 36 may allow UUID-based presence |
| Tracking | What a stable advertisement trades away in privacy |
| Pairing | The extra CDM association dialog in the flow |
| Waking a killed app | CDM presence observing (chosen over a foreground service) |
| Web rendering | Blur, animation and Skia on web; try a couple of cards early |
| Mirroring | WebCodecs in WebKitGTK on Linux |
| Toolchain | Rust 1.94, Node 24 and Bun were present; C++ build tools for Tauri unconfirmed |

## 12. Open questions

- Pager or a desktop grid? (Later decisions say mostly the same pager as the phone; an earlier note still listed this as open.)
- What exactly goes in the desktop-only options on Tiles?
- Final list of phone status fields.
- Does "desktop actively seeks out" mean the desktop advertising?
- Which basic edits are allowed to queue offline, beyond ticking a todo?

## Related idea: Shizuku

A separate, unstarted idea: an optional enhanced mode giving Leaf shell (adb-level) privileges on the phone through Shizuku. For LeafDesk, it would allow launch-app, input and unlock without a cable or desktop adb. It must stay optional: the user installs and starts Shizuku, and on non-root Android 11+ it needs restarting after each reboot.

## Superseded and rejected

- **Superseded:** LeafDesk as a separate project beside the launcher repo (`leaf-desk`). Replaced by the monorepo.
- **Superseded:** a foreground service as the way to stay reachable. Replaced by CDM presence observing.
- **Superseded:** "queue or disable edits while disconnected?" Resolved in section 5.
- **Rejected:** "All HTTP: the phone serves a styled web page and the desktop just finds it." Plain-HTTP pages lack the secure context needed for WebCodecs and clipboard, and adb, scrcpy and the keychain need a native desktop app anyway. The native Tauri app stays the main product. Don't propose the web page as a foundation again.
