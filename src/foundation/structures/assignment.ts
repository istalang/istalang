/**
 * Each of some items given a slot it fits, where some slots take one item at most: the members of a
 * union each meeting an alternative of a condition, a shape taken by one member at most. A search,
 * not the first slot each item fits, as an early item may fit the one slot a later one needs.
 *
 * What an item fits depends on the item and the slot alone, so each pair is asked once, and what
 * the items from one on find depends only on the slots taken, so each such state is searched once:
 * without both, the backtracking is exponential in the items where a late one fits nothing.
 */

/** The slots items are assigned to (the banner). */
export interface Slots<Item, Slot, Fit> {
  readonly slots: readonly Slot[];
  /**
   * What `item` in `slot` gives; undefined where it doesn't fit. Asked once per pair, so it reads
   * the two alone and leaves nothing behind.
   */
  readonly gives: (item: Item, slot: Slot) => Fit | undefined;
  /** Whether one item at most takes `slot`. */
  readonly takesOne: (slot: Slot) => boolean;
}

/**
 * The slot each of `items` takes with what it gives there, in their order, slots tried in theirs;
 * undefined where no assignment exists.
 */
export function assignedApart<Item, Slot, Fit>(
  items: readonly Item[],
  { slots, gives, takesOne }: Slots<Item, Slot, Fit>,
): readonly (readonly [Slot, Fit])[] | undefined {
  type Assigned = readonly (readonly [Slot, Fit])[] | undefined;
  const fits = new Map<number, Fit | undefined>();
  const fitAt = (item: Item, index: number, slot: Slot, at: number) => {
    const key = index * slots.length + at;
    if (!fits.has(key)) {
      fits.set(key, gives(item, slot));
    }
    return fits.get(key);
  };
  const searched = new Map<string, Assigned>();
  const from = (index: number, taken: ReadonlySet<number>): Assigned => {
    const key = `${index}:${slots.map((_, at) => (taken.has(at) ? 1 : 0)).join('')}`;
    if (!searched.has(key)) {
      searched.set(key, searchedFrom(index, taken));
    }
    return searched.get(key);
  };
  // `item` in the slot at `at`, and the items after it assigned around it.
  const placed = (index: number, item: Item, at: number, taken: ReadonlySet<number>): Assigned => {
    const slot = slots[at];
    const found = slot === undefined || taken.has(at) ? undefined : fitAt(item, index, slot, at);
    if (slot === undefined || found === undefined) {
      return undefined;
    }
    const rest = from(index + 1, takesOne(slot) ? new Set([...taken, at]) : taken);
    return rest && [[slot, found], ...rest];
  };
  const searchedFrom = (index: number, taken: ReadonlySet<number>): Assigned => {
    const item = items[index];
    if (item === undefined) {
      return [];
    }
    for (const at of slots.keys()) {
      const found = placed(index, item, at, taken);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  };
  return from(0, new Set());
}
