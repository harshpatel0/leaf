export interface DeskComputer {
  id: string;
  /** What it calls itself. */
  name: string;
  /** Allowed to change cards, not only see them. */
  canEdit: boolean;
  connected: boolean;
}

export interface DeskStatus {
  /** The server is on: paired computers on this WiFi can connect. */
  on: boolean;
  /** Where, for typing into LeafDesk when it can't find the phone. */
  address: string | null;
  /** Waiting for the computer whose code was scanned. */
  pairing: boolean;
  /** Why it's off although it was asked to be on: no WiFi, or something went wrong. */
  problem: 'wifi' | 'failed' | null;
  computers: DeskComputer[];
}

export interface DeskMessage {
  computer: string;
  canEdit: boolean;
  json: string;
}

export type DeskModuleEvents = {
  onStatus: (status: DeskStatus) => void;
  onMessage: (message: DeskMessage) => void;
};
