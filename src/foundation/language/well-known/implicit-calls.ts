/**
 * The functions the language's constructs call by name, with no call written in the source (§3.1,
 * §8.4, §10.2, §11.3, §12, §19.1, §11.1, §16): indexing and iteration, conversions, templates, a range's inclusive end,
 * array patterns, panics and disposal.
 */

/** Symbol-dispatched function names (§10.2), including the reserved callable spelling. */
export const operatorFunctions = {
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

/** The range `..=` builds, its end one past the written end in the step's direction (§19.3). */
export const inclusiveRangeFunction = '_inclusiveRange';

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

/** What `x!` calls on none (§10.4), and what a program calls to panic (§12). */
export const panicFunction = 'panic';

/** What `await` and each `select` case call on what they wait on (proposal 8, Rule 5). */
export const awaitFunction = 'onAwait';

/**
 * What a host extern's wrapper calls for the future its host fills (§17.2): a pending future of the
 * run's, which the host's native is given and the run settles with what the host gives.
 */
export const hostFutureFunction = '_pendingFuture';

/**
 * What lowering calls around a wait (proposal 8, Rule 5): the prelude's new wait of the running
 * call; where a case's value is put, the resolver of the case, which puts the value it is resolved
 * with there and decides the wait for the case's position, and that value taken out once the wait
 * is decided for it; the notice that the call parks on the wait; and, for a `select` with an
 * `else`, the position a wait was decided for at once, or -1, the wait then given up.
 */
export const waitFunctions = {
  wait: '_wait',
  caseInto: '_caseInto',
  caseResolver: '_caseResolver',
  caseTaken: '_caseTaken',
  decided: '_decided',
  parking: '_parking',
} as const;

/** The function `Disposable` requires (§8.4, §16). */
export const disposeFunction = 'dispose';
