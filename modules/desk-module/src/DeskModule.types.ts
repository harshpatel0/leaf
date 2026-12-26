/**
 * `edit`: change cards. `notifications`: see and answer them. `clipboard`: share what's copied, both ways. `photos`: see and
 * copy photos and videos. `files`: look through, copy and add files. `keys`: have the keys from Settings → Connections.
 */
export type DeskPermission = 'edit' | 'notifications' | 'clipboard' | 'photos' | 'files' | 'organise' | 'keys';

/** Your answer to using photos and files, on top of the permission: `none` until a computer first tries. All but `always` are forgotten when LeafDesk turns off. */
export type DeskFilesAnswer = 'none' | 'asking' | 'yes' | 'always' | 'no';

/** How the phone is doing. */
export interface DeskPhoneStatus {
  /** Percent. */
  battery: number | null;
  /** Plugged in, or on a wireless charger. */
  charging: boolean;
  /** Left out by a Leaf from before it said so, as are the next two. */
  charger?: 'cable' | 'wireless' | null;
  /** About how long until it's full, when the phone can tell. */
  minutesToFull?: number | null;
  batterySaver?: boolean;
  network: 'wifi' | 'mobile' | 'other' | 'none';
  ringer: 'on' | 'vibrate' | 'silent';
  doNotDisturb: boolean;
  freeGb: number;
}

export interface DeskComputer {
  id: string;
  /** What it calls itself. */
  name: string;
  /** What you let it do besides see cards. */
  may: DeskPermission[];
  connected: boolean;
  /** Connected over WiFi, WiFi Direct or by cable. Otherwise it's Bluetooth, which only takes small things. */
  fast: boolean;
  /** How. Null when it isn't connected. */
  way: 'cable' | 'wifi' | 'direct' | 'bluetooth' | null;
  /** It's on Bluetooth and has asked for WiFi, which you've switched off. */
  wantsWifi: boolean;
  files: DeskFilesAnswer;
}

export interface DeskStatus {
  /** The WiFi's way in is open: paired computers on this WiFi can connect. */
  on: boolean;
  /** Where, for typing into LeafDesk when it can't find the phone. */
  address: string | null;
  /** Waiting for the computer whose code was scanned. */
  pairing: boolean;
  /** Why it's off although it was asked to be on: no WiFi, or something went wrong. */
  problem: 'wifi' | 'failed' | null;
  /** It may open by itself, for a paired computer that's near by Bluetooth or cable. */
  wifi: boolean;
  /** Paired computers may call over Bluetooth. */
  nearby: boolean;
  /** Why they can't although they may: Bluetooth is off, Leaf isn't allowed to use it, or something went wrong. */
  nearbyProblem: 'off' | 'permission' | 'failed' | null;
  /** Paired computers may have the phone join them over WiFi Direct, for as long as they've something too big for Bluetooth. */
  direct: boolean;
  /** This phone can do that: it has WiFi Direct, and Android 10 or later. */
  directAble: boolean;
  /** Android lets Leaf. */
  directAllowed: boolean;
  /** Null: it's closed, as it mostly is. */
  directState: 'opening' | 'on' | null;
  /** Paired computers may call by cable, through Android's USB debugging. */
  cable: boolean;
  /** They can't although they may. */
  cableFailed: boolean;
  computers: DeskComputer[];
}

export interface DeskMessage {
  computer: string;
  may: DeskPermission[];
  json: string;
}

/** Something a computer did with photos or files, or a `picture` it put on the clipboard. The same again soon after isn't said. */
export interface DeskDoing {
  computer: string;
  what: 'photos' | 'files' | 'play' | 'folder' | 'rename' | 'move' | 'copy' | 'delete' | 'deletePhotos' | 'album' | 'picture';
  /** How many files, where that means something. */
  count: number;
}

/** A file on its way to or from a computer: as it starts, a few times a second, and as it ends. */
export interface DeskMoving {
  computer: string;
  transfer: number;
  name: string;
  /** From the phone. */
  sending: boolean;
  /** Bytes. */
  done: number;
  size: number;
  state: 'going' | 'done' | 'stopped';
}

export type DeskModuleEvents = {
  onDoing: (doing: DeskDoing) => void;
  onMoving: (moving: DeskMoving) => void;
  onStatus: (status: DeskStatus) => void;
  onMessage: (message: DeskMessage) => void;
  onPhone: (status: DeskPhoneStatus) => void;
  onCopied: (copied: { text: string }) => void;
  onScreenshot: () => void;
};
