import type { Release } from '@/consts/changelog';

/**
 * What changed in each version of LeafDesk: in its settings → What's new, once after an update, and on each release. Newest first. As in
 * Leaf's (src/consts/changelog.ts), an entry is for someone coming from the version before it. Add one whenever LeafDesk's version goes up.
 */
export const DESK_CHANGELOG: Release[] = [
  {
    version: '0.4.0',
    date: '2026-12-29',
    changes: [
      { kind: 'new', text: 'The tray window now runs Leaf Runtime, your phone’s Leaf on your computer: Root, Tiles and Drawer, with your cards, apps and look. The classic list is still there in settings, and suits a mouse better.' },
      { kind: 'new', text: 'Swipe two fingers sideways in it to change page, up over its bottom bar for your pinned tiles, and down over its top bar for At a Glance, further for Leaf Assistant.' },
      { kind: 'new', text: 'If Windows’ three-finger swipes are set to Nothing, three fingers up or down do the same from anywhere in it.' },
      { kind: 'new', text: 'Cards from your phone’s card packs work here. Your phone runs them, and a card’s settings show what you’ve let its pack do. Needs Leaf 2.1.0.' },
      { kind: 'new', text: 'Locks work on Macs, with Touch ID or your password, and on Linux, with your system’s password.' },
      { kind: 'improved', text: 'Your phone’s apps are on the tray’s Drawer page, so their own icon by the clock only shows with the classic tray.' },
      { kind: 'improved', text: 'Tiles, drawers and themes in the tray follow your phone. They’re arranged and chosen there, so the tray doesn’t offer to.' },
      { kind: 'improved', text: 'The window with your phone’s app or screen has one bar. Its controls are along the top, beside the window’s own buttons.' },
      { kind: 'improved', text: 'LeafDesk’s icons by the clock have nothing behind them, and take the colour of the bar they’re on.' },
      { kind: 'fixed', text: 'On a Mac, an open photo’s name is no longer under the window’s buttons.' },
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-27',
    changes: [
      { kind: 'new', text: 'Open your phone’s apps in windows of their own, several at once. Each changes its layout as you resize it, and your phone’s own screen stays as it is.' },
      { kind: 'new', text: 'Your phone’s apps have an icon by the clock, with your pinned apps, drawers and a search. On Windows they have a button in the taskbar too.' },
      { kind: 'new', text: 'WiFi Direct opens by itself for photos, files and your phone’s screen when there’s no WiFi to share, and closes when you’re done. It needs a Windows computer that has it.' },
      { kind: 'new', text: 'Copy a picture or take a screenshot on your computer and it’s on your phone’s clipboard too, over WiFi or a cable.' },
      { kind: 'new', text: 'The Media card has what’s playing on your computer, with its controls.' },
      { kind: 'new', text: 'Right-click a notification to open its app, on your phone or in a window here.' },
      { kind: 'new', text: 'Delete photos, and find the ones you have more than once.' },
      { kind: 'new', text: 'Save notes to your computer as Markdown or PDF.' },
      { kind: 'new', text: 'Ask for Windows Hello each time you open one of your phone’s apps.' },
      { kind: 'new', text: 'LeafDesk tells you when a newer one is out, and puts it in place when you say so.' },
      { kind: 'new', text: 'On Linux, install it with apt or dnf and it updates with everything else.' },
      { kind: 'improved', text: 'Pair once, and it moves between cable, WiFi and Bluetooth by itself. Bluetooth has a switch of its own, which says what’s in the way.' },
      { kind: 'improved', text: 'Your apps and their icons stay on your computer, encrypted, so they’re there at once over Bluetooth.' },
      { kind: 'improved', text: 'The title bar can be read on any wallpaper, and messages in the corner stack rather than cover each other.' },
      { kind: 'improved', text: 'Drag the side of a full screen card to make it wider.' },
      { kind: 'fixed', text: 'Bluetooth stays connected while your phone is locked, and when some of what’s sent goes missing.' },
      { kind: 'fixed', text: 'Photos and backgrounds are shown in full quality.' },
      { kind: 'fixed', text: 'Windows Hello asks once, not twice.' },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-26',
    changes: [
      { kind: 'new', text: 'Your phone’s notifications on your computer, with their buttons and replies.' },
      { kind: 'new', text: 'Look through your phone’s photos, albums, videos and files. Copy or drag them either way, and rename, move or delete them.' },
      { kind: 'new', text: 'Use your phone’s screen from your computer, or an Android desktop beside it. This needs USB debugging.' },
      { kind: 'new', text: 'Copy on one and paste on the other.' },
      { kind: 'new', text: 'Connect by USB cable, or over Bluetooth for small things when there’s no WiFi.' },
      { kind: 'new', text: 'At a Glance, notifications and cards in a small window by the clock.' },
      { kind: 'new', text: 'Lock LeafDesk, or only your photos and files, with Windows Hello.' },
      { kind: 'new', text: 'Pinned cards, Leaf Assistant, and cards from servers and other apps.' },
      { kind: 'new', text: 'A tour of what it does.' },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-25',
    changes: [{ kind: 'new', text: 'The first LeafDesk: pair your phone, and use its cards on your computer over WiFi.' }],
  },
];
