/**
 * A pick in a list of picks (a checkbox group's values, a table's selected row ids): turning one on
 * adds it at the end, off removes it. One home, so every multi-pick keeps its order alike. Picks
 * are compared by their JSON (option.tsx `choiceKey`), so a pick that is an enum's variant is one.
 */

import { choiceKey } from './option/option.tsx';

/** `list` with `item` in it when `on`, without it otherwise. */
export const toggled = <T>(list: readonly T[], item: T, on: boolean): T[] => {
  const others = list.filter((each) => choiceKey(each) !== choiceKey(item));
  return on ? [...others, item] : others;
};
