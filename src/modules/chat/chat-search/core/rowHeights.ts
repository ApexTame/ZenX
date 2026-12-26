const EstimatedRowHeight = 36;
const MinHeightDelta = 0.5;

/** Fenwick tree prefix sums keep variable-height rows searchable in O(log N) time. */
export class SearchRowHeights {
  private count = 0;
  private revision = 0;
  private orderRevision = 0;
  private deltas = new Float64Array(1);
  private readonly measured = new Map<number, number>();
  private readonly newestFirst: boolean;

  constructor(newestFirst = false) {
    this.newestFirst = newestFirst;
  }

  get version(): number {
    return this.revision;
  }

  offset(index: number, count = this.count): number {
    const clamped = Math.min(count, Math.max(0, index));
    // Index samples in chronological order so new messages do not relabel older measurements.
    return this.newestFirst ? this.prefix(count) - this.prefix(count - clamped) : this.prefix(clamped);
  }

  private prefix(count: number): number {
    let height = count * EstimatedRowHeight;
    // During render the new rows are still estimates until the layout effect grows the tree.
    for (let cursor = Math.min(this.count, count); cursor > 0; cursor -= cursor & -cursor)
      height += this.deltas[cursor];
    return height;
  }

  resize(nextCount: number, orderRevision = 0): void {
    if (orderRevision !== this.orderRevision) {
      this.orderRevision = orderRevision;
      this.measured.clear();
      this.deltas.fill(0);
      this.revision += 1;
    }
    this.count = nextCount;
    if (nextCount < this.deltas.length) return;
    this.deltas = new Float64Array(2 ** Math.ceil(Math.log2(nextCount + 1)));
    for (const [index, height] of this.measured) this.addDelta(index, height - EstimatedRowHeight);
  }

  measure(row: number, height: number): number {
    const index = this.newestFirst ? this.count - row - 1 : row;
    if (index < 0 || index >= this.count) return 0;
    const previous = this.measured.get(index);
    const difference = height - (previous ?? EstimatedRowHeight);
    if (Math.abs(difference) < MinHeightDelta) {
      if (previous === undefined) this.measured.set(index, EstimatedRowHeight);
      return 0;
    }

    this.measured.set(index, height);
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
