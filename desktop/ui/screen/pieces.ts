/** Reads what comes of the phone's screen: scrcpy's own packets, each after a byte saying which stream it's of (mirror/src/screen.rs). */

export type Piece =
  /** The picture is this big from here on. */
  | { is: 'size'; width: number; height: number }
  /** What a decoder needs before anything else. */
  | { is: 'setup'; data: Uint8Array }
  /** `whole`: it needs none before it. */
  | { is: 'frame'; at: number; whole: boolean; data: Uint8Array }
  /** 48,000 times a second, two 16-bit numbers. */
  | { is: 'sound'; data: Uint8Array };

const SOUND = 1;
const HEAD = 13;
/** In a head's first byte. */
const SIZE = 0x80;
const SETUP = 0x40;
const WHOLE = 0x20;

export function read(piece: ArrayBuffer): Piece | null {
  if (piece.byteLength < HEAD) return null;
  const head = new DataView(piece);
  const data = new Uint8Array(piece, HEAD);
  if (head.getUint8(0) === SOUND) return { is: 'sound', data };
  const flags = head.getUint8(1);
  if (flags & SIZE) return { is: 'size', width: head.getUint32(5), height: head.getUint32(9) };
  if (flags & SETUP) return { is: 'setup', data };
  // In microseconds. The top bits are the flags.
  const at = (head.getUint32(1) & 0x1fffffff) * 2 ** 32 + head.getUint32(5);
  return { is: 'frame', at, whole: (flags & WHOLE) !== 0, data };
}

/** Which kind of H.264 it is, as WebCodecs names them, from the setup's own words. */
export function codecOf(setup: Uint8Array): string | null {
  for (let i = 0; i + 6 < setup.length; i++) {
    // 0, 0, 1, then a part of type 7, which starts with it.
    if (setup[i] || setup[i + 1] || setup[i + 2] !== 1 || (setup[i + 3] & 0x1f) !== 7) continue;
    return `avc1.${[...setup.subarray(i + 4, i + 7)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  }
  return null;
}
