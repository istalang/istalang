/**
 * The words that start a type or a pattern, and the variance markers, as the parser keys its
 * tables and completion offers them (grammar-words.ts).
 */

import type { Word } from './grammar-words.ts';
import { headForms, startsOf } from './head-forms.ts';

/** The words a condition's keyword part starts with, each its relation (proposal 22, Rule 2). */
export const conditionRelations = [
  'in',
  'extends',
  'within',
  'exactly',
] as const satisfies readonly Word[];

/**
 * What starts a type (§4.2, §5.2, §8.3, §6.4): function types, anonymous structs, `any`'s values,
 * a struct's keys, a value's declared type, a type `match` case's type variables, the literal types spelled as words, and a
 * keyword condition standing for the type at a nested position of a condition.
 */
export const typeWords = [
  ...startsOf(headForms.functionType),
  'struct',
  'any',
  'keyof',
  'typeof',
  'infer',
  'true',
  'false',
  ...conditionRelations,
] as const satisfies readonly Word[];

export type TypeWord = (typeof typeWords)[number];

/**
 * What starts a pattern (§11.3): an anonymous struct's, the literals spelled as words, and the
 * call-like `any(X)`.
 */
const patternWords = ['struct', 'true', 'false', 'none', 'any'] as const satisfies readonly Word[];

export type PatternWord = (typeof patternWords)[number];

/**
 * What may prefix a type parameter of a struct, an enum or an extern struct (§8.1), saying how its
 * instantiations relate: `gives` covariant, `takes` contravariant. A pack's stands before its
 * `...`, the slot `each` will share (tracker F26).
 */
export const varianceMarkers = ['gives', 'takes'] as const satisfies readonly Word[];

export type VarianceMarker = (typeof varianceMarkers)[number];
