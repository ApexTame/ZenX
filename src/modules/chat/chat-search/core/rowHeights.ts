const EstimatedRowHeight = 36;
const MinHeightDelta = 0.5;

/** Fenwick tree prefix sums keep variable-height rows searchable in O(log N) time. */
export class SearchRowHeights {
  private count = 0;
  private revision = 0;
  private deltas = new Float64Array(1);
  private readonly measured = new Map<number, number>();

  get version(): number {
    return this.revision;
  }

  offset(index: number): number {
    const clamped = Math.min(this.count, Math.max(0, index));
    let height = clamped * EstimatedRowHeight;
    for (let cursor = clamped; cursor > 0; cursor -= cursor & -cursor) height += this.deltas[cursor];
    return height;
  }

  resize(nextCount: number): void {
    this.count = nextCount;
    if (nextCount < this.deltas.length) return;
    this.deltas = new Float64Array(2 ** Math.ceil(Math.log2(nextCount + 1)));
    for (const [index, height] of this.measured) this.addDelta(index, height - EstimatedRowHeight);
  }

  measure(index: number, height: number): number {
    const previous = this.measured.get(index);
    const difference = height - (previous ?? EstimatedRowHeight);
    this.measured.set(index, height);
    if (Math.abs(difference) < MinHeightDelta) return 0;

    this.revision += 1;
    this.addDelta(index, difference);
    // Newly mounted rows already occupy their measured height in the layout.
    return previous === undefined ? 0 : difference;
  }

  find(scrollOffset: number): number {
    let low = 0;
    let high = this.count;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (this.offset(mid + 1) <= scrollOffset) low = mid + 1;
      else high = mid;
    }
    return Math.min(low, Math.max(0, this.count - 1));
  }

  private addDelta(index: number, difference: number): void {
    for (let cursor = index + 1; cursor < this.deltas.length; cursor += cursor & -cursor) {
      this.deltas[cursor] += difference;
    }
  }
}
