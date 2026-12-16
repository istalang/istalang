/**
 * Random struct shapes for property tests over computed types (docs/proposals/4-computed-types.md)
 * and the combination engine's field-loop sets (../conformance/combinations/equivalences/): a
 * non-empty subset of a pool of fields in any declaration order, so a rule that goes by name order
 * meets fields declared out of it. Apart from computed.test-kit.ts, whose editor probes the engine
 * would load for nothing.
 */

import fc from 'fast-check';

/** A generated struct field with a name, type, initial literal, and alternate literal. */
export interface GeneratedField {
  readonly name: string;
  readonly type: 'Int' | 'String' | 'Bool';
  readonly value: string;
  readonly nextValue: string;
}

const fieldPool: GeneratedField[] = [
  { name: 'zeta', type: 'Int', value: '10', nextValue: '11' },
  { name: 'alpha', type: 'String', value: '"a"', nextValue: '"b"' },
  { name: 'mu', type: 'Bool', value: 'true', nextValue: 'false' },
  { name: 'beta', type: 'Int', value: '20', nextValue: '21' },
  { name: 'omega', type: 'String', value: '"z"', nextValue: '"y"' },
];

/**
 * Arbitrary non-empty subset of fields in arbitrary declaration order (to test name-order rules).
 */
export const generatedFieldsArbitrary: fc.Arbitrary<readonly GeneratedField[]> = fc
  .shuffledSubarray(fieldPool, { minLength: 1, maxLength: 5 })
  .map((items) => [...items]);
