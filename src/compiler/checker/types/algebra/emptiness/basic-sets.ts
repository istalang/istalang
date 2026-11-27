/**
 * Each primitive clause is over one base, with at least one positive atom (descriptors.ts).
 * Its only atoms are the whole base and individual literals, so a positive literal fixes its
 * only possible value. Without one, the clause keeps the base less its excluded literals.
 * Bool reaches a clause through its two literal descriptors. Float is inhabited but has no
 * literal type a witness can name.
 */

import type { LiteralType, LiteralValue, Type } from '../../type/index.ts';
import { literalType } from '../../type/literals.ts';
import { primitiveType } from '../../type/primitives.ts';

/** Undefined for the empty set. A singleton keeps its atom until its witness is named. */
type PrimitiveSet =
  | LiteralType
  | { readonly kind: 'cofinite'; readonly excluded: ReadonlySet<LiteralValue> }
  | undefined;

function valuesOf(pos: readonly Type[], neg: readonly Type[]): PrimitiveSet {
  const excluded = new Set<LiteralValue>();
  for (const atom of neg) {
    if (atom.kind !== 'literal') {
      return undefined;
    }
    excluded.add(atom.value);
  }
  let required: LiteralType | undefined;
  for (const atom of pos) {
    if (atom.kind === 'literal') {
      if (excluded.has(atom.value) || (required !== undefined && atom.value !== required.value)) {
        return undefined;
      }
      required = atom;
    }
  }
  return required ?? { kind: 'cofinite', excluded };
}

/** Whether no value belongs to every positive atom and to none of the negative atoms. */
export function basicEmpty(pos: readonly Type[], neg: readonly Type[]): boolean {
  return valuesOf(pos, neg) === undefined;
}

/** A one-value type for a value the clause holds, when the language can name one. */
export function basicSample(
  base: string,
  pos: readonly Type[],
  neg: readonly Type[],
): Type | undefined {
  const set = valuesOf(pos, neg);
  if (set === undefined) {
    return undefined;
  }
  if (set.kind === 'literal') {
    return literalType(set.value);
  }
  switch (base) {
    case 'Int':
      return literalType(firstAvailable(set.excluded, BigInt));
    case 'String':
      return literalType(firstAvailable(set.excluded, stringNumbered));
    case 'None':
    case 'Unit':
      return primitiveType(base);
    default:
      return undefined;
  }
}

/** Finite exclusions always leave a value in the base's infinite witness sequence. */
function firstAvailable(
  excluded: ReadonlySet<LiteralValue>,
  valueAt: (index: number) => LiteralValue,
): LiteralValue {
  for (let index = 0; ; index += 1) {
    const value = valueAt(index);
    if (!excluded.has(value)) {
      return value;
    }
  }
}

const letters = 26;
const firstLetter = 'a'.charCodeAt(0);

/** The `index`-th string of `"", "a", …, "z", "aa", …`. */
function stringNumbered(index: number): string {
  if (index === 0) {
    return '';
  }
  const last = String.fromCharCode(firstLetter + ((index - 1) % letters));
  return `${stringNumbered(Math.floor((index - 1) / letters))}${last}`;
}
