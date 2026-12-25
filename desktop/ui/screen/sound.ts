const RATE = 48_000;
/** Kept in hand, in seconds, so a late piece isn't heard as a gap. */
const AHEAD = 0.06;
/** More than this and it's behind the picture: some is left out. */
const MOST = 0.25;

/** Plays the phone's sound as it comes. */
export class Sound {
  private readonly context = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' });
  private next = 0;

  /** A web page may only make a sound once you've used it. */
  wake = (): void => {
    if (this.context.state === 'suspended') void this.context.resume();
  };

  take(data: Uint8Array): void {
    const count = Math.floor(data.length / 4);
    const now = this.context.currentTime;
    if (count === 0 || this.context.state !== 'running' || this.next - now > MOST) return;
    const samples = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const buffer = this.context.createBuffer(2, count, RATE);
    for (const side of [0, 1]) {
      const to = buffer.getChannelData(side);
      for (let i = 0; i < count; i++) to[i] = samples.getInt16(i * 4 + side * 2, true) / 32768;
    }
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.context.destination);
    if (this.next < now) this.next = now + AHEAD;
    source.start(this.next);
    this.next += buffer.duration;
  }

  end(): void {
    void this.context.close();
  }
}
