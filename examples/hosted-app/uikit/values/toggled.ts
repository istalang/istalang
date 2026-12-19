/**
 * A pick in a list of picks (a checkbox group's values, a table's selected row ids): turning one on
 * adds it at the end, off removes it. One home, so every multi-pick keeps its order alike.
 */

/** `list` with `item` in it when `on`, without it otherwise. */
export const toggled = <T>(list: readonly T[], item: T, on: boolean): T[] =>
  on ? [...list.filter((each) => each !== item), item] : list.filter((each) => each !== item);
