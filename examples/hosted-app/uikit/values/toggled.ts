/**
 * A pick in a list of picks (a checkbox group's values, a table's selected row ids): turning one on
 * adds it at the end, off removes it. One home, so every multi-pick keeps its order alike. Picks
 * are one choice by their JSON (option/choice-value.ts `sameChoice`), an enum's variant among them.
 */

import { sameChoice } from './option/choice-value.ts';

/** `list` with `item` in it when `on`, without it otherwise. */
export const toggled = <T>(list: readonly T[], item: T, on: boolean): T[] => {
  const others = list.filter((each) => !sameChoice(each, item));
  return on ? [...others, item] : others;
};
