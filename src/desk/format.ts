import type { AccentTone, SurfaceStyle, ThemeId } from '@/consts/colors';
import type { FontFamilyId } from '@/consts/fonts';
import type { ServiceId } from '@/data/connectionsStore';
import type { ArchiveSet, RootCard } from '@/data/rootStore';
import type { TileSettings } from '@/data/tilesStore';
import type { DrawerHorizontal, DrawerVertical, FolderOpenStyle } from '@/data/uiStore';
import type { Relayed } from '@/external/ask';
import type { CardContext } from '@/external/format';
import type { CardServer, SourcePack } from '@/external/store';
import type { DeskPermission, DeskPhoneStatus } from '@/native/desk';
import type { MediaCommand } from '@/native/notifications';

export type { DeskPermission, DeskPhoneStatus };

/** What Leaf and LeafDesk say to each other (docs/LEAFDESK_PROTOCOL.md). Both apps import this file. */

/** A card on LeafDesk. */
export interface DeskCard extends Omit<RootCard, 'type'> {
  /** Not always one the computer knows: either side can be newer than the other. */
  type: string;
  /**
   * How it's drawn. `data`: by the card's own code, from its data. `kit`: from what its source answers in CardKit (docs/EXTERNAL_CARDS.md),
   * and `data` is its `RemoteCardData`. For cards from outside Leaf. `words`: only a title and summary, and `data` is empty.
   */
  by: 'data' | 'kit' | 'words';
  title: string;
  /** One line about it. */
  summary: string;
  /** What it draws from besides `data` (src/desk/cards/kind.ts). */
  extra?: unknown;
  /** Short for how it is now (src/desk/cards/mark.ts). Not from an older Leaf. */
  mark?: string;
}

/** Where `kit` cards come from: a server, or an app or a card pack on the phone. */
export interface DeskSource extends Pick<CardServer, 'id' | 'url' | 'name' | 'image' | 'cards' | 'on' | 'titles' | 'newer'> {
  /** An app's name and package, and whether it's trusted. */
  app?: { packageName: string; label: string; trusted: boolean };
  /** A card pack, whether it's on the phone, and what you've let it do there. */
  pack?: { here: boolean } & Pick<SourcePack, 'code' | 'allowed' | 'sites' | 'online'>;
  /** A server the computer may ask by itself. Anything else, and any server it can't reach, is asked through the phone. */
  direct: boolean;
  /** What its cards say isn't to be kept on disk. */
  private: boolean;
}

/** A `kit` card's `extra`: what's changed on the phone that its source would tell differently. */
export interface DeskKitExtra {
  /** The `<state>` the phone has for it. */
  state: string | null;
  /** Its app has said there's something new. */
  news: boolean;
}

/** Asked of a card, as its source would be. The phone knows where that is: a computer can only name the card. */
export type DeskCardQuestion = Relayed & Pick<CardContext, 'settings' | 'state'>;

/** Leaf's look, so LeafDesk's is the same. */
export interface DeskLook {
  theme: ThemeId;
  accent: string;
  accentTone: AccentTone;
  surfaceStyle: SurfaceStyle;
  fontFamily: FontFamilyId;
  /** The Material You colour. */
  seed: string | null;
  /** Frosted surfaces, over the picture behind everything. */
  blurEnabled: boolean;
  compactCards: boolean;
  /** The cheekier lines for when there are no messages. Not from an older Leaf. */
  cheekyEmpty?: boolean;
  /** Pinned cards take less height. Not from an older Leaf. */
  slimPinned?: boolean;
  /** How a folder of apps opens. Not from an older Leaf. */
  folderOpen?: FolderOpenStyle;
  /** How Tiles is laid out, so the tray's Leaf matches the phone's. None are from an older Leaf, and each is as Settings has it (uiStore). */
  drawerVertical?: DrawerVertical;
  drawerHorizontal?: DrawerHorizontal;
  useDrawers?: boolean;
  hidePinnedTiles?: boolean;
  rememberPullOut?: boolean;
  pinnedStripOnRoot?: boolean;
  showPinnedInRoot?: boolean;
  jumpPinnedLook?: boolean;
  /** The picture Leaf has behind everything, to ask for with `image`. Another picture has another address. Null: none, or none it can share. */
  wallpaper: string | null;
}

export interface DeskNotification {
  key: string;
  app: string;
  /** The app's package, to open it on the computer. Null: it has nothing to open there. Not from an older Leaf, which can't open a notification either. */
  package?: string | null;
  title: string;
  text: string;
  time: number;
  /** The app's icon, and a chat's picture: to ask for with `image`. Neither is from an older Leaf. */
  icon?: string;
  picture?: string;
  /** A chat's latest messages. No sender: it was you. */
  messages?: { sender: string | null; text: string; time: number }[];
  canReply: boolean;
  /** The app's own buttons. */
  actions: { index: number; title: string }[];
}

/** One thing in At a Glance. */
export interface DeskGlance {
  id: string;
  /** Which kind it is (GLANCE_SOURCES in src/glance/sources.ts). Not always one the computer knows. */
  source: string;
  title: string;
  text?: string;
  /** A verification code, to copy. */
  code?: string;
  /** A photo, to copy. */
  photo?: string;
  /** The card on Root it's about. */
  card: string | null;
}

/** Something playing on the computer, or paused there. */
export interface DeskPlayer {
  key: string;
  /** The app's name. */
  app: string;
  title: string;
  artist: string | null;
  album: string | null;
  state: 'playing' | 'paused' | 'buffering';
  /** As the message was sent. */
  positionMs: number;
  durationMs: number | null;
  speed: number;
  canPrevious: boolean;
  canNext: boolean;
  canSeek: boolean;
  /** Its cover, which comes in a `cover` message of its own. */
  art: string | null;
}

export interface DeskPhoto {
  id: string;
  time: number;
  video: boolean;
  name: string;
  size: number;
}

/** One of a few that are the same. `album`: the name of the one it's in. */
export type DeskCopy = DeskPhoto & { album: string };

export interface DeskAlbum {
  id: string;
  name: string;
  count: number;
  /** Its newest photo, for a picture of it. */
  cover: string;
}

export interface DeskFile {
  name: string;
  folder: boolean;
  size: number;
  time: number;
}

/** A picture or part of a file, in base64. `type`: as the web names them ("image/png"). */
export interface DeskBytes {
  type: string;
  data: string;
}

/** Something Leaf Assistant offers to do. `id` is for asking it to. */
export interface DeskOffer {
  id: string;
  label: string;
}

/** What Leaf Assistant says back (`Reply` in src/assistant/answer.ts). */
export interface DeskReply {
  say: string;
  lines: string[];
  source: string | null;
  /** The card it came from, to go to. */
  card: string | null;
  cardLabel: string | null;
  /** Asked to go there, so do. */
  go: boolean;
  offers: DeskOffer[];
  also: DeskReply[];
}

/**
 * What a computer can ask: what goes with each question, and what comes back. Those up to `recent` are answered by
 * modules/desk-module (DeskShare.kt), not in JS.
 */
/** An app on the phone. `icon`: to ask for with `image`. */
export interface DeskApp {
  /** Its package, or for a web app or a shortcut a name of Leaf's own. */
  app: string;
  name: string;
  icon?: string;
  /** Only Leaf can open it, on the phone. */
  web?: boolean;
}

/** Your apps, but for those you've hidden. The rest name them by `app`. */
export interface DeskApps {
  /** A to Z. */
  apps: DeskApp[];
  /** Others that are among the pinned tiles or in a drawer, where you see them on the phone: shortcuts, and apps you've hidden from the list. Not from an older Leaf. */
  tucked?: DeskApp[];
  /** Pinned tiles, in order. */
  pinned: (string | { folder: string; name: string; apps: string[] })[];
  /** The drawers on Tiles. `icon` is one of DRAWER_ICONS. */
  drawers: { id: string; name: string; icon: string; apps: string[] }[];
  /** Tiles you've made wide or marked, by app. Not from an older Leaf. */
  tiles?: Record<string, TileSettings>;
}

export interface DeskQuestions {
  /** Whether you've already said on the phone that this computer may use photos and files. Asking for any would have it ask you. */
  ready: { with: object; gives: boolean };
  /**
   * Newest first, a page at a time. `before`: from the last page; null when that was all. `album`: only what's in it. `bin`: whether what's deleted
   * goes to a bin on the phone, where it's kept for 30 days. Not there from a Leaf that can't delete photos.
   */
  photos: { with: { before?: string; album?: string }; gives: { items: DeskPhoto[]; before: string | null; bin?: boolean } };
  /** The folders photos are in, fullest use of late first. */
  albums: { with: object; gives: DeskAlbum[] };
  /** A photo, or a still from a video, no larger than `size` each way: a JPEG in base64. */
  picture: { with: DeskFileRef & { size: number }; gives: string };
  /** What's in a folder, by its path in the phone's shared storage (`''` for the top). `more`: there's too much to list. */
  folder: { with: { path: string }; gives: { items: DeskFile[]; more: boolean } };
  /** Files added or changed lately, newest first, each with its path. Not photos or videos. */
  recent: { with: object; gives: (DeskFile & { path: string })[] };
  /**
   * Moves files about, with the `organise` permission as well as `files`. Paths are as in `folder`; `path` with a new folder is where it goes. Gives where
   * they are now. Nothing's ever replaced: one whose name is taken gets a number after it. What's deleted is gone for good.
   */
  change: { with: DeskChangeFiles; gives: string[] };
  /** To the bin, or for good where `photos` says there's none. With the `organise` permission as well as `photos`. Gives how many. */
  deletePhotos: { with: { photos: string[] }; gives: number };
  /** Photos that are the same file more than once, the ones taking the most space first. In each, the one it'd keep is first. Takes a while. */
  copies: { with: object; gives: DeskCopy[][] };
  /** Puts copies of photos in an album, with the `organise` permission as well as `photos`. Gives how many: one that's there already isn't copied. */
  addToAlbum: { with: { photos: string[]; album: string }; gives: number };
  /**
   * Up to `length` bytes of a video or sound from `from`, for playing it while it's still on the phone. `size`: of all of it. `still`: of a picture
   * instead, to show as it is. Refused for a kind computers can't show (HEIC), and by a Leaf from before that: ask for a `picture`.
   */
  part: { with: DeskFileRef & { from: number; length: number; still?: true }; gives: DeskBytes & { size: number } };
  /** A picture Leaf made or saved itself, by the `file://` address in something it sent: an app's icon, a song's cover. */
  image: { with: { uri: string; /** No longer than this each way. An older Leaf always stops at 1920. */ size?: number }; gives: DeskBytes };
  /** Opens one of the phone's own settings on it, to help set up seeing its screen. Android allows that while Leaf is in front. */
  setting: { with: { which: 'about' | 'developer' }; gives: boolean };
  /** Something only the phone knows, for a card on Root that shows it: `name` is one of CALLS in src/desk/calls.ts. */
  call: { with: { name: string; args: unknown[] }; gives: unknown };
  /** Whether Leaf Assistant is on, and a few things to ask it. */
  assistant: { with: object; gives: { on: boolean; try: string[] } };
  /**
   * Null: it has nothing to say to that. `now`: you've finished typing, so what can simply be done is done. `keepLook`: asked from
   * where the theme can't be changed (the tray's Leaf). An older Leaf changes it anyway.
   */
  say: { with: { question: string; now: boolean; keepLook?: boolean }; gives: DeskReply | null };
  /** Does what it offered. Needs the `edit` permission. */
  accept: { with: { offer: string }; gives: DeskReply };
  /**
   * What's in At a Glance now, apart from what's only a notification: those are sent as they are. Asked while someone's looking.
   * `dismiss`: takes that one away first, as swiping it does. Needs the `edit` permission.
   */
  glance: { with: { dismiss?: string }; gives: DeskGlance[] };
  apps: { with: object; gives: DeskApps };
  /** Opens it on the phone itself, which Android allows while the phone's unlocked. Needs the `edit` permission. */
  openApp: { with: { app: string }; gives: boolean };
  /** What a `kit` card's source says: XML, for src/external/format.ts to read. A tap needs the `edit` permission. */
  card: { with: { card: string; question: DeskCardQuestion }; gives: string };
  /** A picture from a `kit` card's source, in base64. */
  cardPicture: { with: { card: string; src: string }; gives: string };
}

export type DeskChangeFiles = { do: 'folder'; path: string; name: string } | { do: 'rename'; path: string; name: string } | { do: 'move'; paths: string[]; to: string } | { do: 'copy'; paths: string[]; to: string } | { do: 'delete'; paths: string[] };

/** A file on the phone. */
export type DeskFileRef = { photo: string } | { path: string };

export type ToDesk =
  /** `may`: what this computer is allowed to do. The phone checks again each time. */
  | { t: 'hello'; may: DeskPermission[]; look: DeskLook }
  | { t: 'phone'; status: DeskPhoneStatus }
  /** As `cards`, newest first. Only with the `notifications` permission. */
  | { t: 'notifications'; order: string[]; changed: DeskNotification[] }
  /** Copied on the phone. Only with the `clipboard` permission, as is the same from the computer. */
  | { t: 'clip'; text: string }
  /**
   * Keys for outside services, for cards that need one. Only with the `keys` permission. LeafDesk's Rust side takes them out and keeps
   * them in the system's keychain; its window only ever gets stand-ins (service_keys.rs).
   */
  | { t: 'keys'; keys: Partial<Record<ServiceId, string>> }
  /** Something a card may have asked for with `call` is different now. */
  | { t: 'changed'; what: DeskChange[] }
  /** A button of one of the computer's players was pressed. `to`: where to, in milliseconds, for `seek`. Not from an older Leaf. */
  | { t: 'player'; key: string; do: Exclude<MediaCommand, 'open'>; to?: number }
  /** Something to tell the person at the computer. */
  | { t: 'notice'; message: string }
  /**
   * `order`: every card, top to bottom; one not in it is gone. `changed`: those the computer doesn't have as they are now. `off`: types you've switched off. `pins` isn't from an older Leaf.
   * `marks`: the first of these has each card's mark in place of the cards, and the computer asks for those it lacks with `want`.
   */
  | { t: 'cards'; order: string[]; changed: DeskCard[]; off: string[]; pins?: DeskPins; marks?: Record<string, string> }
  | { t: 'reply'; id: string; ok: true; value: unknown }
  /** `waitMs`: not to be asked again sooner than this. */
  | { t: 'reply'; id: string; ok: false; message: string; waitMs?: number }
  /** Everywhere `kit` cards come from, before the cards themselves. `allowHttp`: for servers on your own network. */
  | { t: 'sources'; list: DeskSource[]; allowHttp: boolean }
  /** You've said on the phone whether this computer may use photos and files for now. */
  | { t: 'files'; allowed: boolean }
  /** `sets`: a card was added that several archived ones left data for; which to bring back is asked there. */
  | { t: 'result'; id: string; ok: true; sets?: ArchiveSet[] }
  /** `clash`: changed on the phone meanwhile. The card as it is now has been sent just before. */
  | { t: 'result'; id: string; ok: false; clash: boolean; message: string };

/** A change to one card's data, made on LeafDesk. */
export interface DeskEdit {
  t: 'edit';
  id: string;
  card: string;
  set: Record<string, unknown>;
  unset: string[];
  /** The card's `updatedAt` that this was made on top of, and what the changed fields held in it. */
  base: number;
  was: Record<string, unknown>;
}

/** Something done on a card that isn't a change to its data. What `action` and `value` mean is up to its type. */
export interface DeskAct {
  t: 'act';
  id: string;
  card: string;
  action: string;
  value?: unknown;
}

/** Where cards' calls get their news from. `screenshots`: there's a new one, for At a Glance. Not from an older Leaf. */
export type DeskChange = 'notifications' | 'media' | 'transtrack' | 'apps' | 'screenshots';

/** The cards pinned to Tiles, in order. `onlyThere`: you've chosen to leave them out of Root. */
export interface DeskPins {
  cards: string[];
  onlyThere: boolean;
}

/** A change to which cards are on Root, or where. */
export type DeskArrange = { t: 'arrange'; id: string } & (
  /** `card`: a new id, which it keeps. */
  | { do: 'add'; card: string; type: string; data: Record<string, unknown> }
  /** Deletes it, keeping what it held as Leaf does. */
  | { do: 'archive'; card: string }
  /** Cards that are shown, top to bottom. Any that aren't named stay where they are. */
  | { do: 'order'; order: string[] }
  | { do: 'group'; card: string; group: string | null }
  | { do: 'power'; card: string; on: boolean }
  /** To Tiles. */
  | { do: 'pin'; card: string; on: boolean }
  /** Brings back one of the `sets` an added card was offered. */
  | { do: 'restore'; card: string; set: string }
);

/** What to do with a notification. */
export type DeskAnswer = { t: 'answer'; key: string } & ({ do: 'dismiss' } | { do: 'open' } | { do: 'reply'; text: string } | { do: 'action'; index: number });

/**
 * What Rust and Kotlin say to each other, and neither passes on: `ping`, `pong`, `paired`, `unpair`, `nearby` (the phone may be called over
 * Bluetooth), `wifi` with an `address` (where to move over to), and all of moving files. `wifi` from a computer asks you to turn it on.
 */
export type DeskAsk = { [Q in keyof DeskQuestions]: { t: 'ask'; id: string; what: Q } & DeskQuestions[Q]['with'] }[keyof DeskQuestions];

export type FromDesk = DeskAsk | DeskEdit | DeskArrange | DeskAct | DeskAnswer | DeskPlaying | { t: 'clip'; text: string } | { t: 'refresh' } | { t: 'want'; cards: string[] } | { t: 'wifi' } | DeskScreen;

/**
 * What's playing on the computer: all of it, whenever any of it changes other than by playing on. A cover follows once, as a small JPEG in
 * a `data:` address, and not over Bluetooth. Not from an older LeafDesk.
 */
export type DeskPlaying = { t: 'media'; players: DeskPlayer[] } | { t: 'cover'; id: string; data: string };

/** It has the phone's screen open, or a desktop on it. Null: not any more. From src-tauri/src/features/screen.rs, and not from an older LeafDesk. */
export interface DeskScreen {
  t: 'screen';
  /** `app`: one or more of its apps, each in a window of its own. */
  view: 'phone' | 'desktop' | 'app' | null;
}

/** Whether two saved values are the same to a person. Alarm ids aren't: they're this phone's own, and come and go by themselves. */
export function sameData(a: unknown, b: unknown): boolean {
  return a === b || bare(a) === bare(b);
}

const bare = (value: unknown) => JSON.stringify(value, (key, inner: unknown) => (key === 'alarmId' || inner === null ? undefined : inner));
