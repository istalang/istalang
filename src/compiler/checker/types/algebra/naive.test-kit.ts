/**
 * The naive twin (proposal 21 design 11): emptiness decided the plainest way, which every answer of
 * the algebra must agree with. It shares no code with the algebra but the seam.
 *
 * - Both sides of a question become one disjunctive normal form eagerly, negatives included: no
 *   descriptor memo, no lazy split, no fast path, no table, no budget.
 * - A base's values are enumerated from a pool: every literal the question's atoms name and one
 *   value none names, rather than computed as finite and cofinite sets.
 * - A tuple splits by the textbook product rule; nominal and function values are their own types'
 *   down-sets (a value has one type, and is of every type above it); an `any` type holds what meets
 *   it and is covered by no concrete type; a type parameter reads as its bound when positive and
 *   as `Never` when negative, its traits only beside a member parameter, another open atom's
 *   against a negative `any` type too: a union meets a trait through a function of its own (§8.2),
 *   so a `T: C` may hold values of a type meeting no `C`, `none` of a `String?` meeting `Default`,
 *   and is inside no `any(C)`.
 */

import {
  openTypeBoundOf,
  openUpperBoundOf,
  unionStoodFor,
} from '../conditions/reading/open-bounds.ts';
import { typeKeys } from '../identity/type-keys/index.ts';
import { mustHold } from '../type/answers.ts';
import { isComputed } from '../type/computed/computed-types.ts';
import type { AnyType, FunctionType, LiteralValue, NominalType, Type } from '../type/index.ts';
import { literalBase } from '../type/literals.ts';
import { unfoldRecursive } from '../type/recursive-types.ts';
import type { TypeRules } from '../type/type-rules.ts';

interface Conjunction {
  readonly pos: readonly Type[];
  readonly neg: readonly Type[];
}

const top: Conjunction = { pos: [], neg: [] };

/** A value of each base with literal types that no literal of a question names. */
const unnamed = new Map<string, (named: ReadonlySet<LiteralValue>) => LiteralValue>([
  [
    'Int',
    (named) =>
      1n +
      [...named].reduce<bigint>(
        (most, value) => (typeof value === 'bigint' && value > most ? value : most),
        0n,
      ),
  ],
  ['String', (named) => `${[...named].join('')}!`],
]);

function both(first: readonly Conjunction[], second: readonly Conjunction[]): Conjunction[] {
  return first.flatMap((one) =>
    second.map((other) => ({ pos: [...one.pos, ...other.pos], neg: [...one.neg, ...other.neg] })),
  );
}

/** How deep a normal form unfolds recursive types before taking what is left as nothing. */
const deepest = 50;

/** `type` as a normal form. */
function positiveForm(type: Type, depth: number): Conjunction[] {
  if (depth > deepest) {
    return [];
  }
  switch (type.kind) {
    case 'union':
      return type.members.flatMap((member) => positiveForm(member, depth + 1));
    case 'meet':
      return type.parts.map((part) => positiveForm(part, depth + 1)).reduce(both, [top]);
    case 'difference':
      return both(positiveForm(type.of, depth + 1), negatedForm(type.minus, depth + 1));
    case 'recursive':
      return positiveForm(unfoldRecursive(type), depth + 1);
    default:
      return atomsOfBasic(type).map((atom) => ({ pos: [atom], neg: [] }));
  }
}

/** The values `type` doesn't hold, as a normal form. */
function negatedForm(type: Type, depth: number): Conjunction[] {
  if (depth > deepest) {
    return [top];
  }
  switch (type.kind) {
    case 'union':
      return type.members.map((member) => negatedForm(member, depth + 1)).reduce(both, [top]);
    case 'meet':
      return type.parts.flatMap((part) => negatedForm(part, depth + 1));
    case 'difference':
      return [...negatedForm(type.of, depth + 1), ...positiveForm(type.minus, depth + 1)];
    case 'recursive':
      return negatedForm(unfoldRecursive(type), depth + 1);
    default:
      return [{ pos: [], neg: atomsOfBasic(type) }];
  }
}

/** An atom as the atoms it is: `Bool` its two literals, `Never` none. */
function atomsOfBasic(type: Type): readonly Type[] {
  if (type.kind !== 'primitive' || (type.name !== 'Bool' && type.name !== 'Never')) {
    return [type];
  }
  return type.name === 'Never'
    ? []
    : [true, false].map((value): Type => ({ kind: 'literal', value }));
}

/** The naive twin of the algebra's emptiness, for `rules`. */
export class NaiveTwin {
  readonly #rules: TypeRules;
  readonly #assumed = new Set<string>();

  constructor(rules: TypeRules) {
    this.#rules = rules;
  }

  /** Whether no value is of every type of `pos` and of no type of `neg`. */
  empty(pos: readonly Type[], neg: readonly Type[]): boolean {
    const key = JSON.stringify([pos.map(keyOf).sort(), neg.map(keyOf).sort()]);
    if (this.#assumed.has(key)) {
      return true;
    }
    this.#assumed.add(key);
    try {
      const forms = [
        ...pos.map((type) => positiveForm(type, 0)),
        ...neg.map((type) => negatedForm(type, 0)),
      ].reduce(both, [top]);
      return forms.every((form) => this.#atomsEmpty(form.pos, form.neg));
    } finally {
      this.#assumed.delete(key);
    }
  }

  below(lower: Type, upper: Type): boolean {
    return this.empty([lower], [upper]);
  }

  #atomsEmpty(pos: readonly Type[], neg: readonly Type[]): boolean {
    if ([...pos, ...neg].some((atom) => atom.kind === 'error')) {
      return false;
    }
    const open = (atom: Type) =>
      atom.kind === 'parameter' || atom.kind === 'variable' || isComputed(atom);
    if (pos.some((atom) => open(atom) && neg.some((other) => keyOf(other) === keyOf(atom)))) {
      return true;
    }
    const traitsCount = pos.some(
      (atom) => atom.kind === 'parameter' && unionStoodFor(atom, this.#rules) !== undefined,
    );
    const negativeAny = neg.some((atom) => atom.kind === 'any');
    const bounds = pos
      .filter(open)
      .flatMap(
        (atom) =>
          this.#boundOf(atom, traitsCount || (negativeAny && atom.kind !== 'parameter')) ?? [],
      );
    if (bounds.length > 0) {
      return this.empty(
        [...pos.filter((atom) => !open(atom)), ...bounds],
        neg.filter((atom) => !open(atom)),
      );
    }
    return this.#concreteEmpty(
      pos.filter((atom) => !open(atom)),
      neg.filter((atom) => !open(atom)),
    );
  }

  #boundOf(atom: Type, traitsCount: boolean): Type | undefined {
    return (traitsCount ? openUpperBoundOf : openTypeBoundOf)(atom, this.#rules);
  }

  #concreteEmpty(pos: readonly Type[], neg: readonly Type[]): boolean {
    if (pos.length === 0) {
      return false;
    }
    const anys = pos.filter((atom): atom is AnyType => atom.kind === 'any');
    const concrete = pos.filter((atom) => atom.kind !== 'any');
    const negativeAnys = neg.filter((atom): atom is AnyType => atom.kind === 'any');
    if (concrete.length === 0) {
      const given = anys.flatMap((atom) => atom.traitBounds);
      return negativeAnys.some((target) =>
        target.traitBounds.every((needed) =>
          mustHold(this.#rules.traitImplies(given, needed), 'fails'),
        ),
      );
    }
    const meets = (atom: Type, target: AnyType) =>
      mustHold(this.#rules.meets(atom, target), 'fails');
    if (anys.some((target) => concrete.some((atom) => !meets(atom, target)))) {
      return true;
    }
    if (negativeAnys.some((target) => concrete.some((atom) => meets(atom, target)))) {
      return true;
    }
    const heads = new Set(concrete.map(headOf));
    if (heads.size > 1) {
      return true;
    }
    const same = neg.filter((atom) => headOf(atom) === headOf(concrete[0] as Type));
    switch (concrete[0]?.kind) {
      case 'tuple':
      case 'anonymous':
        return this.#productEmpty(concrete.map(itemsOf), same.map(itemsOf));
      case 'nominal':
        return this.#nominalEmpty(concrete as NominalType[], same as NominalType[]);
      case 'function':
        return this.#functionEmpty(concrete as FunctionType[], same as FunctionType[]);
      default:
        return basicEmpty(concrete, same);
    }
  }

  #productEmpty(pos: readonly (readonly Type[])[], neg: readonly (readonly Type[])[]): boolean {
    const width = pos[0]?.length ?? 0;
    const split = (
      items: readonly Conjunction[],
      negatives: readonly (readonly Type[])[],
    ): boolean => {
      if (items.some((item) => this.empty(item.pos, item.neg))) {
        return true;
      }
      const [first, ...rest] = negatives;
      return (
        first !== undefined &&
        items.every((_, index) =>
          split(
            items.map((item, at) =>
              at === index ? { ...item, neg: [...item.neg, first[index] as Type] } : item,
            ),
            rest,
          ),
        )
      );
    };
    return split(
      Array.from({ length: width }, (_, index) => ({
        pos: pos.map((items) => items[index] as Type),
        neg: [],
      })),
      neg,
    );
  }

  #nominalEmpty(pos: readonly NominalType[], neg: readonly NominalType[]): boolean {
    const variances = this.#rules.varianceOf((pos[0] as NominalType).entity.declaration);
    const lowers = (index: number) => pos.map((each) => each.arguments[index] as Type);
    const relates = (index: number, upper: Type) => {
      switch (variances[index]) {
        case 'covariant':
          return this.empty(lowers(index), [upper]);
        case 'contravariant':
          return this.empty([upper], lowers(index));
        default:
          return lowers(index).every(
            (lower) => this.below(lower, upper) && this.below(upper, lower),
          );
      }
    };
    const width = (pos[0] as NominalType).arguments.length;
    const indices = Array.from({ length: width }, (_, index) => index);
    if (
      indices.some(
        (index) =>
          variances[index] !== 'covariant' &&
          variances[index] !== 'contravariant' &&
          !relates(index, lowers(index)[0] as Type),
      )
    ) {
      return true;
    }
    const parts = pos.map((each) => this.#rules.partsOf(each));
    const [first] = parts;
    if (
      first?.kind === 'fields' &&
      first.fields.some((_, field) =>
        this.empty(
          parts.flatMap((each) => (each.kind === 'fields' ? [each.fields[field] as Type] : [])),
          [],
        ),
      )
    ) {
      return true;
    }
    if (
      first?.kind === 'variants' &&
      first.variants.every((variant, at) =>
        variant.fields.some((_, field) =>
          this.empty(
            parts.flatMap((each) =>
              each.kind === 'variants' ? [each.variants[at]?.fields[field] as Type] : [],
            ),
            [],
          ),
        ),
      )
    ) {
      return true;
    }
    return neg.some((upper) =>
      indices.every((index) => relates(index, upper.arguments[index] as Type)),
    );
  }

  #functionEmpty(pos: readonly FunctionType[], neg: readonly FunctionType[]): boolean {
    const shape = (type: FunctionType) =>
      `${type.parameters.map((parameter) => parameter.passing.kind).join()}|${type.pack === undefined}`;
    const first = pos[0] as FunctionType;
    if (pos.some((each) => shape(each) !== shape(first))) {
      return true;
    }
    // A word the meet writes is one every function of `pos` writes; `upper` must write it too.
    const wordsBelow = (upper: FunctionType) =>
      upper.parameters.every((parameter, index) =>
        (['mut', 'esc'] as const).every((word) => {
          const allWrite = pos.every((each) => {
            const passing = each.parameters[index]?.passing;
            return passing?.kind === 'value' && passing[word];
          });
          return !allWrite || (parameter.passing.kind === 'value' && parameter.passing[word]);
        }),
      );
    return neg
      .filter((upper) => shape(upper) === shape(first) && wordsBelow(upper))
      .some(
        (upper) =>
          upper.parameters.every((parameter, index) =>
            this.empty(
              [parameter.type],
              pos.map((each) => each.parameters[index]?.type as Type),
            ),
          ) &&
          (upper.pack === undefined ||
            this.empty(
              [upper.pack],
              pos.map((each) => each.pack as Type),
            )) &&
          this.empty(
            pos.map((each) => each.result),
            [upper.result],
          ) &&
          this.empty(
            pos.map((each) => each.mark),
            [upper.mark],
          ) &&
          this.empty(
            pos.map((each) => each.send),
            [upper.send],
          ),
      );
  }
}

/** Whether no pool value of one base is of every atom of `pos` and of no atom of `neg`. */
function basicEmpty(pos: readonly Type[], neg: readonly Type[]): boolean {
  const base = baseName(pos[0] as Type);
  const values = poolOf(base, [...pos, ...neg]);
  const holds = (atom: Type, value: LiteralValue | 'value') =>
    atom.kind === 'literal' ? atom.value === value : true;
  return !values.some(
    (value) => pos.every((atom) => holds(atom, value)) && !neg.some((atom) => holds(atom, value)),
  );
}

/** The values of `base` to try: those `atoms` name, and one none names (the banner). */
function poolOf(base: string, atoms: readonly Type[]): readonly (LiteralValue | 'value')[] {
  if (base === 'Bool') {
    return [true, false];
  }
  const named = new Set(atoms.flatMap((atom) => (atom.kind === 'literal' ? [atom.value] : [])));
  const fresh = unnamed.get(base);
  return fresh === undefined ? ['value'] : [...named, fresh(named)];
}

function keyOf(type: Type): string {
  return typeKeys.typeKey(type);
}

function itemsOf(atom: Type): readonly Type[] {
  if (atom.kind === 'tuple') {
    return atom.elements;
  }
  return atom.kind === 'anonymous' ? atom.fields.map((field) => field.type) : [];
}

function baseName(atom: Type): string {
  if (atom.kind === 'literal') {
    return literalBase(atom.value);
  }
  return atom.kind === 'primitive' ? atom.name : '';
}

function headOf(atom: Type): unknown {
  switch (atom.kind) {
    case 'primitive':
    case 'literal':
      return `basic ${baseName(atom)}`;
    case 'tuple':
      return `tuple ${atom.elements.length}`;
    case 'anonymous':
      return `shape ${atom.fields.map((field) => field.name).join()}`;
    case 'nominal':
      return atom.entity;
    case 'function':
      return 'function';
    default:
      return undefined;
  }
}
