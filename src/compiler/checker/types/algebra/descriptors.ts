/**
 * Each type's descriptor (proposal 21, Rule 1): the type as a union of clauses, each the values of
 * every positive atom that are of none of its negative types. Derived from the type's normal form,
 * never stored in it, memoized per type object, as type keys are (../identity/type-keys.ts).
 *
 * - An atom is a type no question splits further: a primitive or a literal (`Bool` reads as
 *   `true | false`), a tuple, a shape, a nominal type, a function type, an `any` type, a type
 *   parameter, a variable, a computed type, the error type.
 * - A union is its members' clauses, a meet the product of its parts', and a difference its left
 *   side's, each with its right side among the negatives. A negative stays a type: a question
 *   splits it only as far as it must (emptiness.ts), so a union of many members costs one clause.
 * - A recursive type is what it unfolds to; a tuple, struct or function holding it is an atom, so
 *   unfolding stops at the first constructor. A cycle no constructor guards is refused where its
 *   aliases are declared, so none reaches a descriptor.
 * - Atoms of one component can hold one another, atoms of two never: the component is the base of
 *   a primitive or literal, a tuple's arity, a shape's field names, a nominal type's declaration,
 *   or being a function. An `any` type, an open type and the error type have none.
 * - A union's members and a meet's parts are read in identity-key order (keys.ts), so two
 *   spellings of one type have one descriptor.
 * - A descriptor over `mostClauses` clauses is none: its question is past the budget (Rule 2).
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { unfoldRecursive } from '../type/computed-types.ts';
import type { LiteralType, NominalEntity, PrimitiveType, Type } from '../type/index.ts';
import { literalBase, literalType } from '../type/primitives.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { canonical } from './keys.ts';

/** The values of every atom of `pos` that are of no type of `neg`. */
export interface Clause {
  readonly pos: readonly Type[];
  readonly neg: readonly Type[];
}

/** A type as a union of clauses; undefined where it would hold more than `mostClauses`. */
export type Descriptor = readonly Clause[] | undefined;

/** What atoms of one kind can hold one another, as the banner says. */
export type Component = string | NominalEntity;

/** How many clauses a descriptor may have before its question is past the budget. */
const mostClauses = 4096;

const descriptors = new WeakMap<Type, Descriptor>();

/** The recursive types being unfolded into a descriptor now, which a cycle reaches again. */
const unfolding = new Set<Type>();

const boolClauses: readonly Clause[] = [
  { pos: [literalType(true)], neg: [] },
  { pos: [literalType(false)], neg: [] },
];

/** The descriptor of `type` (the banner). */
export function descriptorOf(type: Type): Descriptor {
  const known = descriptors.get(type);
  if (known !== undefined || descriptors.has(type)) {
    return known;
  }
  const descriptor = derived(type);
  descriptors.set(type, descriptor);
  return descriptor;
}

function derived(type: Type): Descriptor {
  switch (type.kind) {
    case 'union':
      return unionOfDescriptors(canonical(type.members).map(descriptorOf));
    case 'meet':
      return canonical(type.parts)
        .map(descriptorOf)
        .reduce(productOf, [{ pos: [], neg: [] }]);
    case 'difference':
      return descriptorOf(type.of)?.map(({ pos, neg }) => ({ pos, neg: [...neg, type.minus] }));
    case 'recursive':
      return unfoldedDescriptor(type);
    case 'primitive':
      if (type.name === 'Never') {
        return [];
      }
      return type.name === 'Bool' ? boolClauses : [{ pos: [type], neg: [] }];
    default:
      return [{ pos: [type], neg: [] }];
  }
}

/** The descriptor of what `type` unfolds to; none of its values where a cycle reaches it again. */
function unfoldedDescriptor(type: Type & { readonly kind: 'recursive' }): Descriptor {
  const node = type.graph.types[type.node] ?? type;
  if (unfolding.has(node)) {
    unreachable('A recursive type reaches itself with no constructor between.');
  }
  unfolding.add(node);
  try {
    return descriptorOf(unfoldRecursive(node));
  } finally {
    unfolding.delete(node);
  }
}

/** The clauses of every descriptor of `each`. */
function unionOfDescriptors(each: readonly Descriptor[]): Descriptor {
  const clauses: Clause[] = [];
  for (const descriptor of each) {
    if (descriptor === undefined || clauses.length + descriptor.length > mostClauses) {
      return undefined;
    }
    clauses.push(...descriptor);
  }
  return clauses;
}

/** The values of both descriptors: each clause of one with each of the other. */
export function productOf(first: Descriptor, second: Descriptor): Descriptor {
  if (first === undefined || second === undefined || first.length * second.length > mostClauses) {
    return undefined;
  }
  return first.flatMap((one) =>
    second.map((other) => ({ pos: [...one.pos, ...other.pos], neg: [...one.neg, ...other.neg] })),
  );
}

/** The primitive base a primitive or literal atom's values are of. */
export function baseNameOf(atom: PrimitiveType | LiteralType): string {
  return atom.kind === 'primitive' ? atom.name : literalBase(atom.value);
}

/** What atoms `atom` can hold one another with; undefined for an `any`, open or error atom. */
export function componentOf(atom: Type): Component | undefined {
  switch (atom.kind) {
    case 'primitive':
    case 'literal':
      return `basic:${baseNameOf(atom)}`;
    case 'tuple':
      return `tuple:${atom.elements.length}`;
    case 'anonymous':
      return `shape:${atom.fields.map((field) => field.name).join(',')}`;
    case 'nominal':
      return atom.entity;
    case 'function':
      return 'function';
    default:
      return undefined;
  }
}

/**
 * Whether `type` holds one value: it is not empty and its values are all equal, named by its type.
 * A literal, `None`, `Unit`, a struct with no field (a shared struct's value is a handle, one of
 * many), and a tuple of these. Two such types of different keys share no value and hold no other's.
 */
export function holdsOneValue(type: Type, rules: Pick<TypeRules, 'partsOf'>): boolean {
  return oneValued(type, (leaf) => {
    if (leaf.kind !== 'nominal' || leaf.entity.declaration.kind !== 'StructDeclaration') {
      return false;
    }
    const parts = rules.partsOf(leaf);
    return parts.kind === 'fields' && parts.fields.length === 0;
  });
}

/**
 * Whether `type` holds one value by its form alone (`holdsOneValue`), reading no declaration, as
 * building a union may not: a struct with no field isn't told.
 */
export function holdsOneValueByForm(type: Type): boolean {
  return oneValued(type, () => false);
}

/** Whether `type` holds one value, a type no form tells deciding by `ofLeaf`. */
function oneValued(type: Type, ofLeaf: (leaf: Type) => boolean): boolean {
  switch (type.kind) {
    case 'literal':
      return true;
    case 'primitive':
      return type.name === 'None' || type.name === 'Unit';
    case 'tuple':
      return type.elements.every((element) => oneValued(element, ofLeaf));
    default:
      return ofLeaf(type);
  }
}
