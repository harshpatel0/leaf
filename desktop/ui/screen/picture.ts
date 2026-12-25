import { codecOf, type Piece } from './pieces';

const CANT = 'This computer’s web view can’t play the picture your phone sends (H.264).';

/** Turns what comes into a picture on a canvas. Only the newest is ever drawn: late is worse than missing. */
export class Picture {
  private decoder: VideoDecoder | null = null;
  private setup: Uint8Array | null = null;
  private next: VideoFrame | null = null;
  private drawing = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly trouble: (why: string) => void,
    /** There's something to see. */
    private readonly drawn: () => void,
  ) {}

  take(piece: Piece): void {
    if (piece.is === 'setup') this.begin(piece.data);
    if (piece.is !== 'frame' || !this.decoder) return;
    let { data } = piece;
    if (this.setup) {
      if (!piece.whole) return;
      // The first one brings the setup along.
      const both = new Uint8Array(this.setup.length + data.length);
      both.set(this.setup);
      both.set(data, this.setup.length);
      data = both;
      this.setup = null;
    }
    this.decoder.decode(new EncodedVideoChunk({ type: piece.whole ? 'key' : 'delta', timestamp: piece.at, data }));
  }

  private begin(setup: Uint8Array) {
    const codec = codecOf(setup);
    if (typeof VideoDecoder === 'undefined' || !codec) return this.trouble(CANT);
    this.setup = setup;
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    this.decoder = new VideoDecoder({ output: (frame) => this.show(frame), error: () => this.trouble(CANT) });
    this.decoder.configure({ codec, optimizeForLatency: true });
  }

  private show(frame: VideoFrame) {
    this.next?.close();
    this.next = frame;
    this.drawing ||= requestAnimationFrame(() => {
      this.drawing = 0;
      const newest = this.next;
      this.next = null;
      if (!newest) return;
      const { canvas } = this;
      if (canvas.width !== newest.displayWidth || canvas.height !== newest.displayHeight) {
        canvas.width = newest.displayWidth;
        canvas.height = newest.displayHeight;
      }
      canvas.getContext('2d')?.drawImage(newest, 0, 0);
      newest.close();
      this.drawn();
    });
  }

  end(): void {
    cancelAnimationFrame(this.drawing);
    this.next?.close();
    this.next = null;
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    this.decoder = null;
  }
}
