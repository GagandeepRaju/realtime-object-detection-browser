/** Rolling speed figures over the most recent frames. */
export class Speed {
  private readonly modelMs: number[] = [];
  private readonly frameTimes: number[] = [];

  constructor(private readonly window = 30) {}

  /** Records one processed frame: when it happened and how long the model took. */
  add(timeMs: number, modelMs: number): void {
    this.frameTimes.push(timeMs);
    this.modelMs.push(modelMs);
    if (this.frameTimes.length > this.window) {
      this.frameTimes.shift();
      this.modelMs.shift();
    }
  }

  /** Frames processed per second, or null until there are two frames. */
  get framesPerSecond(): number | null {
    const count = this.frameTimes.length;
    if (count < 2) return null;
    const span = this.frameTimes[count - 1] - this.frameTimes[0];
    return span > 0 ? ((count - 1) * 1000) / span : null;
  }

  /** Typical (median) time the model takes for one frame. */
  get medianModelMs(): number | null {
    if (!this.modelMs.length) return null;
    const sorted = [...this.modelMs].sort((a, b) => a - b);
    const middle = sorted.length >> 1;
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  reset(): void {
    this.modelMs.length = 0;
    this.frameTimes.length = 0;
  }
}
