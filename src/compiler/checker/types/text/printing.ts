/**
 * Where a type prints, passed down through every part it prints, so how a part reads depends on
 * what holds it, never on which caller is up the stack: the site assigning braces their kind
 * (decision 32), the types one message spells together, the recursive types under way, and who is
 * how it serves text written into source. Only
 * the primes of parameters printed together accumulate, since a later type's primes follow from
 * an earlier one's.
 */

import { addToGroup } from '../../../../foundation/structures/collections/groups.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { Site } from '../../../syntax/types/conditions.ts';
import type { NominalEntity } from '../type/index.ts';
import type { RecursiveType } from '../type/recursive-types.ts';
import type { Writing } from './naming.ts';
import type { SharedNameReading } from './shared-names.ts';

export interface Printing {
  /**
   * What the site assigns braces, so a struct type printed where a condition stands takes
   * `struct`, as a source's sites set it: a bare operand's and a trait argument's a condition, a
   * keyword's a type.
   */
  readonly site: Site;
  /** How the types one message spells together read apart (`typeTextsTogether`). */
  readonly spelling: Spelling | undefined;
  /** The unlabelled recursive types printing as their bodies, each `…` where reached again. */
  readonly unfolding: ReadonlySet<RecursiveType>;
  /** How it serves text written into source, where it does (naming.ts). */
  readonly writing?: Writing | undefined;
}

interface Spelling {
  /** The distinct type parameters of each name printed so far, in the order they first print. */
  readonly parameters: Map<string, object[]>;
  /** How each nominal type whose name another of them shares reads instead of its name alone. */
  readonly sharedNames: ReadonlyMap<NominalEntity, SharedNameReading>;
}

/** A type spelled alone, where a type stands. */
export const alone: Printing = { site: 'type', spelling: undefined, unfolding: new Set() };

/**
 * The primes telling `parameter` apart from the distinct parameters of its name printed before it
 * in the types spelled together: none for the first, `'` for the second, and so on.
 */
export function primesOf({ spelling }: Printing, name: string, parameter: object): string {
  const together = spelling?.parameters;
  if (together === undefined) {
    return '';
  }
  const printed = together.get(name) ?? [];
  const before = printed.indexOf(parameter);
  if (before >= 0) {
    return "'".repeat(before);
  }
  const primes = "'".repeat(printed.length);
  addToGroup(together, name, parameter);
  return primes;
}

/**
 * How `binder` reads: by the fresh name text written into source gives it, else by its name,
 * primed apart from the distinct parameters of its name printed before it (`primesOf`).
 */
export function binderName(printing: Printing, binder: TypeBinder, identity: object): string {
  const { text } = binder.name;
  return printing.writing?.renamed?.get(binder) ?? `${text}${primesOf(printing, text, identity)}`;
}
