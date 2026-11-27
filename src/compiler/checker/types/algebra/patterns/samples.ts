/**
 * A value of a type, named by a type of that one value (a literal, `None`, `Unit`, a tuple of
 * these), for a message to show (proposal 21 design 7: exhaustiveness asks it for an open leaf).
 *
 * - It reads the descriptor (emptiness/descriptors.ts): the first clause naming a value names the
 *   sample.
 * - A clause of one base takes its least listed value, else the first left of `0, 1, …` or `"",
 *   "a", …` (emptiness/basic-sets.ts); a product clause one value per item, taking the first branch
 *   of CDuce's decomposition (emptiness/components.ts) that names one.
 * - A nominal, function, `any` or open value has no such type, and neither has a clause whose
 *   negatives are meets or differences, which naming would have to split: none is named.
 */

import type { Type } from '../../type/index.ts';
import { tupleType } from '../../type/tuples.ts';
import { basicSample } from '../emptiness/basic-sets.ts';
import { baseNameOf, componentOf, descriptorOf, productOf } from '../emptiness/descriptors.ts';

/** A value of every type of `pos` and of no type of `neg`, as the banner says. */
export function sampleIn(pos: readonly Type[], neg: readonly Type[]): Type | undefined {
  const clauses = pos.map(descriptorOf).reduce(productOf, [{ pos: [], neg: [] }]) ?? [];
  for (const clause of clauses) {
    const negatives = atomsOf([...clause.neg, ...neg]);
    const sample = negatives === undefined ? undefined : sampleOfAtoms(clause.pos, negatives);
    if (sample !== undefined) {
      return sample;
    }
  }
  return undefined;
}

/** `types` split into atoms where only unions need splitting; undefined where more would. */
function atomsOf(types: readonly Type[]): readonly Type[] | undefined {
  const atoms: Type[] = [];
  for (const type of types) {
    const clauses = descriptorOf(type);
    if (
      clauses === undefined ||
      clauses.some((clause) => clause.neg.length > 0 || clause.pos.length !== 1)
    ) {
      return undefined;
    }
    atoms.push(...clauses.flatMap((clause) => clause.pos));
  }
  return atoms;
}

/** A value of every atom of `pos` and of no atom of `neg`. */
function sampleOfAtoms(pos: readonly Type[], neg: readonly Type[]): Type | undefined {
  const [first] = pos;
  const component = first === undefined ? undefined : componentOf(first);
  if (
    first === undefined ||
    component === undefined ||
    pos.some((atom) => componentOf(atom) !== component)
  ) {
    return undefined;
  }
  const negatives = neg.filter((atom) => componentOf(atom) === component);
  if (neg.some((atom) => componentOf(atom) === undefined)) {
    return undefined;
  }
  switch (first.kind) {
    case 'primitive':
    case 'literal':
      return basicSample(baseNameOf(first), pos, negatives);
    case 'tuple':
      return tupleSample(
        first.elements.map((_, index) => ({
          pos: pos.map((atom) => itemOf(atom, index)),
          neg: [],
        })),
        negatives.map((atom) => (atom.kind === 'tuple' ? atom.elements : [])),
      );
    default:
      return undefined;
  }
}

function itemOf(atom: Type, index: number): Type {
  return atom.kind === 'tuple' ? (atom.elements[index] ?? atom) : atom;
}

/** One item of a product clause, as emptiness/components.ts splits it. */
interface Item {
  readonly pos: readonly Type[];
  readonly neg: readonly Type[];
}

/** A tuple of the products `items` describe and of none of `negatives`' item tuples. */
function tupleSample(
  items: readonly Item[],
  negatives: readonly (readonly Type[])[],
): Type | undefined {
  const [negative, ...rest] = negatives;
  if (negative === undefined) {
    const samples = items.map((item) => sampleIn(item.pos, item.neg));
    return samples.every((each) => each !== undefined) ? tupleType(samples) : undefined;
  }
  for (const index of items.keys()) {
    const sample = tupleSample(
      items.map((item, at) =>
        at === index ? { pos: item.pos, neg: [...item.neg, negative[index] as Type] } : item,
      ),
      rest,
    );
    if (sample !== undefined) {
      return sample;
    }
  }
  return undefined;
}
