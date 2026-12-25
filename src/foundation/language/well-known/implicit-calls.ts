/**
 * The functions the language's constructs call by name, with no call written in the source (§3.1,
 * §8.4, §10.2, §11.3, §12, §19.1, §11.1, §16): indexing and iteration, conversions, templates,
 * array patterns, panics and disposal.
 */

/**
 * The functions a type declares to record its comparisons and logic, as an SQL condition does,
 * rather than decide them (§10.2).
 */
export const recordingFunctions = {
  equal: 'op_equal',
  less: 'op_less',
  lessOrEqual: 'op_lessOrEqual',
  greater: 'op_greater',
  greaterOrEqual: 'op_greaterOrEqual',
  and: 'op_and',
  or: 'op_or',
  not: 'op_not',
} as const;

/** Symbol-dispatched function names (§10.2), including the reserved callable spelling. */
export const operatorFunctions = {
  ...recordingFunctions,
  add: 'op_add',
  subtract: 'op_subtract',
  multiply: 'op_multiply',
  divide: 'op_divide',
  remainder: 'op_remainder',
  negate: 'op_negate',
  power: 'op_power',
  bitAnd: 'op_bitAnd',
  bitOr: 'op_bitOr',
  bitXor: 'op_bitXor',
  bitNot: 'op_bitNot',
  shiftLeft: 'op_shiftLeft',
  shiftRight: 'op_shiftRight',
  compare: 'op_compare',
  index: 'op_index',
  setIndex: 'op_setIndex',
  call: 'op_call',
} as const;

/** The function loops, comprehensions and spreads call (§8.4). */
export const iterateFunction = 'iterate';

/**
 * The functions an untagged template calls (§3.1): each value's `toString`, as a method, and the
 * prelude's `join` of its texts and values.
 */
export const templateFunctions = {
  toString: 'toString',
  join: 'join',
} as const;

/**
 * What an array pattern calls in the prelude once its length test passed (§11.3): its length, an
 * item counted from the start or, when negative, from the end, and the items between.
 */
export const arrayPatternFunctions = {
  length: 'length',
  item: '_patternItem',
  rest: '_patternRest',
} as const;

/**
 * What a value converted part by part calls in the prelude (§8.1, §6.4): an array's `map` of its
 * items, a map's `_mapValues`, its keys kept, and a future's `_converted` of what it gives.
 */
export const partConversionFunctions = {
  items: 'map',
  values: '_mapValues',
  futureValue: '_converted',
} as const;

/** The static function a conversion `T(x)` calls (§8.4). */
export const conversionFunction = 'from';

/** What `x!` calls (§10.4): an optional's value or a `Result`'s `Ok`, else a panic. */
export const unwrapFunction = '_unwrap';

/** The function `Disposable` requires (§8.4, §16). */
export const disposeFunction = 'dispose';
