const estimatedHeight = 36;

/** Prefix sums keep variable-height rows searchable without walking the whole result list. */
export function createSearchRowHeights() {
  let count = 0;
  let version = 0;
  let changes = new Float64Array(1);
  const measured = new Map<number, number>();

  const add = (index: number, difference: number): void => {
    for (let cursor = index + 1; cursor < changes.length; cursor += cursor & -cursor) changes[cursor] += difference;
  };
  const offset = (index: number): number => {
    let height = Math.min(count, Math.max(0, index)) * estimatedHeight;
    for (let cursor = Math.min(count, index); cursor > 0; cursor -= cursor & -cursor) height += changes[cursor];
    return height;
  };

  return {
    offset,
    get version(): number {
      return version;
    },
    resize(next: number): void {
      count = next;
      if (next < changes.length) return;
      changes = new Float64Array(2 ** Math.ceil(Math.log2(next + 1)));
      measured.forEach((height, index) => add(index, height - estimatedHeight));
    },
    measure(index: number, height: number): number {
      const previous = measured.get(index);
      const difference = height - (previous ?? estimatedHeight);
      measured.set(index, height);
      if (Math.abs(difference) < 0.5) return 0;
      version += 1;
      add(index, difference);
      // Newly mounted rows already occupy their measured height in the layout.
      return previous === undefined ? 0 : difference;
    },
    find(height: number): number {
      let left = 0,
        right = count;
      while (left < right) {
        const middle = (left + right) >>> 1;
        if (offset(middle + 1) <= height) left = middle + 1;
        else right = middle;
      }
      return Math.min(left, Math.max(0, count - 1));
    },
  };
}
