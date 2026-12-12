/**
 * Head forms: a head where it stands, with the modifier groups it takes, in the order they print
 * (modifiers.ts). A function type takes its sendability, while a lambda's follows from its
 * captures (§6.4).
 */

import type { ContextualWord, Keyword } from './keywords.ts';
import { type ModifierGroup, type ModifierWord, modifierGroups } from './modifiers.ts';

/** A head where it stands: its keyword, the groups it takes in their order, and its name. */
export interface HeadForm {
  readonly keyword: 'fn' | 'struct' | 'const';
  readonly groups: readonly ModifierGroup[];
  readonly name: string;
}

export const headForms = {
  /** A defined, local or extern function's. */
  function: {
    keyword: 'fn',
    groups: ['confined', 'extern', 'kind', 'async'],
    name: 'a function declaration',
  },
  requirement: {
    keyword: 'fn',
    groups: ['confined', 'kind', 'async'],
    name: "a trait's function",
  },
  lambda: { keyword: 'fn', groups: ['kind', 'async'], name: 'a lambda' },
  functionType: { keyword: 'fn', groups: ['send', 'kind', 'async'], name: 'a function type' },
  externStruct: { keyword: 'struct', groups: ['extern', 'handle'], name: 'an extern struct' },
  sharedStruct: { keyword: 'struct', groups: ['shared'], name: 'a shared struct' },
  struct: { keyword: 'struct', groups: [], name: 'a struct' },
  /** A top-level `ista const` (§7.1), whose one word is its kind, `ista` alone. */
  contextConstant: { keyword: 'const', groups: ['kind'], name: 'a context constant' },
} as const satisfies Record<string, HeadForm>;

/** The group of `form` holding `word`, if `form` takes it. */
export function groupIn(form: HeadForm, word: ModifierWord): ModifierGroup | undefined {
  return form.groups.find((group) => (modifierGroups[group] as readonly string[]).includes(word));
}

/**
 * What may follow `word` in a head of `form` written in print order: the form's keyword, or a
 * later group's modifier; nothing where `form` doesn't take `word`.
 */
export function followersIn(
  form: HeadForm,
  word: ModifierWord,
): readonly (Keyword | ContextualWord)[] {
  const group = groupIn(form, word);
  if (group === undefined) {
    return [];
  }
  const later = form.groups.slice(form.groups.indexOf(group) + 1);
  return [form.keyword, ...later.flatMap((each) => modifierGroups[each])];
}

/** What may start a head of `form`: its keyword, or any of its modifiers. */
export function startsOf<Form extends HeadForm>(
  form: Form,
): readonly (Form['keyword'] | ModifierWord<Form['groups'][number]>)[] {
  return [form.keyword, ...form.groups.flatMap((group) => modifierGroups[group])];
}
