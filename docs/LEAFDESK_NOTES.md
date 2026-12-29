# LeafDesk notes

What LeafDesk does, what was decided and why, and what to watch for. How it works is in [LEAFDESK_PROTOCOL.md](LEAFDESK_PROTOCOL.md).

LeafDesk and Leaf should come from the same commit: an older Leaf works, but has no pinned cards and can't put photos in albums.

## What it does

- **Home:** pinned cards across the top, At a Glance, notifications you can reply to, cards you can use, add, archive and reorder, recent photos and files.
- **Phone:** all your apps, each in a window of its own if you like, Phone view and Desktop view (scrcpy), with the PIN remembered if you want.
- **Photos and Files:** albums, playing videos, deleting photos and finding duplicates, a file explorer with the usual file operations, and dragging in and out.
- **The tray window:** your phone’s Leaf, or the classic list of pins, At a Glance, notifications and cards.
- **Phone apps in the tray** (with the classic tray): an icon of its own for a small Leaf with only your apps, each opening in its own window. On Windows it has a button in the taskbar too, which works when LeafDesk isn't running.
- **What's playing** on the computer and the phone, on one Media card, with a pill for each source.
- **The tour:** what LeafDesk does, on first run before pairing, and from LeafDesk settings (`desktop/ui/tour/`).
- **Also:** clipboard (text both ways, and pictures from the computer), Leaf Assistant, settings, and locks (Windows Hello, Touch ID, or your Linux password) on what you choose, apps in their own windows included.
- **Connects by** a USB cable, WiFi, or Bluetooth for small things, whichever is best at the time. You pair once. WiFi Direct helps Bluetooth out with photos, files and the screen, from Windows only.

## Decided, and why

- **It's in Leaf's repo.** It runs Leaf's own cards and surfaces from `src/`, and both ends share `src/desk/format.ts`, so a change to either has to land in one commit.
- **The phone is the authority.** A computer asks for a change, and the phone makes it. If both changed, you're asked which to keep. Nothing is merged by itself.
- **Every way of connecting is encrypted the same way** (Noise, IK), cable included, as other programs can reach a local port. There's no plain way to fall back to.
- **Pairing is by a link or QR code**, only while the phone's pairing screen is open, so strangers never cause a prompt. Each computer has its own permissions.
- **It's an app, not a page the phone serves.** Plain http pages can't use the clipboard or decode video, and adb and the keychain need a real program.
- **Card servers' access keys stay on the phone.** Once a computer has a key, Leaf can't take it back.
- **Full screen cards open in a phone-sized pane.** They're made for a phone, and making each fit a desktop isn't worth it.
- **Newest cards come first**, as Root opens at its end. It's a setting.
- **Cards that can't be drawn on a computer are hidden**, not shown as a placeholder.
- **An app in its own window leaves the phone's screen on and has no on-screen keyboard**: the phone is still yours to use, and the computer has a real keyboard. Phone and Desktop view keep both as they were.
- **Free storage is only on Photos and Files**, not in the title bar or tray window.
- **Pins in the tray window are packed together**; on Home they have room.
- **Taking files** copies or downloads (to Downloads/LeafDesk), whichever you've set.
- **Keys without a system keychain** are allowed only after accepting the risk, and never recommended. The PIN isn't remembered then.
- **WiFi Direct is only open while something needs it**, and says so as it opens and closes, because of the phone's battery. Keeping it on in place of Bluetooth is a setting, off to begin with.
- **Bluetooth never asks the phone for pictures it can do without.** Icons come from this computer's own copies, or a placeholder is shown, and the wallpaper stays as it was until there's a better connection.
- **An app window can ask who you are** each time, as apps work there even while the phone is locked. It's a setting, off to begin with.
- **System notifications**, not ones of LeafDesk's own.
- **It doesn't install Leaf.** That's [Leaf Installer](LEAF_INSTALLER.md), an app of its own.
- **Each part stands alone** (`desktop/ui/features/`), and cards run Leaf's own code. A new card or feature shouldn't need changes elsewhere.

## Limits

- It's new, and much of it has been tried on few phones and computers. Windows is the main one, Linux works for most of it, and macOS is built for releases but has never been run.
- Touch ID, Linux’s password prompts and the three-finger swipes haven’t been tried on real hardware.
- WiFi Direct from Windows is new, and has only been tried between one computer and one phone. Both ends keep the WiFi they're on: joining as an ordinary network was tried, and dropped.
- The encryption uses Noise, but nobody independent has reviewed it. Don't promise more than that.

## Not built

- Trusted networks, a connection log and limits on tries
- Android waking Leaf when a computer is near (CompanionDeviceManager)
- WiFi Direct from Linux. macOS has no way for apps to do it
- Three-finger swipes on macOS and Linux
- Arranging tiles from the tray: that’s done on the phone
- Taking whole folders, and dragging several photos at once
- Pinned media, and what's live, among the pins
- App shortcuts, and line-art app icons
- Text copied on the phone while its screen is open in LeafDesk
- Choosing the phone in the tray window when there are several

## Before a release

- LeafDesk has its own version, apart from Leaf's: in `desktop/package.json`, `desktop/src-tauri/tauri.conf.json`, `desktop/src-tauri/Cargo.toml` and `desktop/Cargo.lock`.
- Say what changed in `desktop/ui/changelog.ts`. LeafDesk shows it once after an update.
- [RELEASING.md](RELEASING.md) has the rest, and how it updates itself.
- The Windows installer isn't signed, so SmartScreen may warn about it.

## Worth knowing

- **Windows commands that open a window must be `async`**, or the app hangs.
- **HTML drag and drop doesn't work inside the window**, because Tauri takes file drops. `drag.ts` uses pointer events.
- **react-native-web passes on only some mouse events.** `onClick`, `onContextMenu`, `onPointerDown`, `onPointerEnter` and `onPointerLeave` work; `onClickCapture` doesn't, so `Pins.tsx` listens on the element.
- **Adding a native module to a card** needs a stand-in in `desktop/shims/`, listed in `STAND_INS` in `desktop/metro.config.js`.
- **The tour's clips** are recorded from the made-up phone by `tools/demo-phone/leafdesk.js`. They're loaded whole and played from memory, as Tauri's own addresses may not be able to go back to the start.
- **`drag` must use the same GTK crates as Tauri and `rfd`**: 2.2, not 2.1.
- **A cable that only charges looks like a LeafDesk fault.** Try another first.
