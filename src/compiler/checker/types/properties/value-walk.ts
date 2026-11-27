/**
 * What a value of a type holds, at any depth (proposal 21, note 7): the one walk every property of
 * what values hold folds over, so each property says only what a part says itself and how parts'
 * answers combine: sendability and relevance (traits/derived/sendability.ts), must-use, the data
 * kind (value-kinds.ts), handle reach (rules/lifetimes/type-reach.ts), finiteness (finiteness.ts)
 * and opaque layouts (rules/parametricity/opaque-types.ts).
 *
 * - A type holds what its parts hold, one level down by its kind (`heldPartsOf`): a tuple's elements,
 *   an anonymous struct's fields, a union's members, a mapped type's fields and value, and a
 *   declared type's parts as the question's view reads them (`ValueView`). A value of a meet is a
 *   value of each side, and one of a difference a value of its `of`, so those are its parts, and
 *   each side's own properties hold of it (Rule 6); a fold says how a meet's sides combine. Its
 *   parts are one step down (`guaranteedTypesOf`), not `askGuaranteed`'s whole descent, since the
 *   walk itself visits each part, its path ending every cycle.
 * - Questions differ only in how a declared type, an unreduced type `match` and a function hold
 *   parts, so those are the view's: what a value keeps (`heldView`), what code handling it may come
 *   to hold (`handledView`, the data kind's), and what its layout reads (`laidOutView`). A search
 *   for known storage also visits the named fields that an opaque record's bounds guarantee.
 * - A type reached again on its own path is not walked into again (coinductive): it says only
 *   what the fold says of a type reached again, nothing more for most, the
 *   type itself for a fold looking for it (a struct holding itself, a handle a cell points back
 *   to). A fold may also see what a part holds through the part (`through`), as a handle's cells
 *   make its inner reach. A recursive type is its unfolding, which shares its key, so the unfolding
 *   is folded under the recursive type's own step. Every view leaves out what would make
 *   instantiations endless, as the expansion rule decides (rules/expansion/): layouts read such a
 *   field as the error type, and the written view skips it and an endless type `match`'s cases. So
 *   a walk meets finitely many types, and the path alone ends it. An answer resting on no type
 *   still on the path is the type's wherever it is reached, so the walk keeps it (Tarjan's
 *   lowlink) and walks a part many values share once, not once per path to it.
 */

import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import { writtenFieldGroups } from '../../../syntax/declarations/field-defaults.ts';
import { typeParametersOf } from '../../../syntax/declarations/type-parameters.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { typeKeys } from '../identity/type-keys.ts';
import { substitute, substitutionFor } from '../parts/substitution.ts';
import { isOpaque, type MatchType, unfolded } from '../type/computed-types.ts';
import { nominalPartsOf } from '../type/field-projections.ts';
import { type FunctionType, membersOf, type NominalType, type Type } from '../type/index.ts';
import { guaranteedTypesOf } from '../type/value-guarantees.ts';

/** Each view selects which type information establishes a held part for its question. */
export interface ValueView {
  readonly boundedFields?: (type: Type) => readonly Type[];
  readonly nominal: (type: NominalType) => readonly Type[];
  readonly match: (type: MatchType) => readonly Type[];
  readonly function: (type: FunctionType) => readonly Type[];
}

/** What reading a declared type's checked fields reads of the checker. */
type FieldReader = Pick<CheckerContext, 'fieldsOf' | 'variantsOf' | 'sharedValueOf'>;

/** What reading what values keep reads of the checker. */
export type HeldReader = FieldReader & Pick<CheckerContext, 'externHeldOf'>;

/** What reading written types reads of the checker. */
type WrittenReader = Pick<
  CheckerContext,
  'moduleOf' | 'resolveType' | 'typeMatches' | 'typeRules' | 'isEndlessField'
>;

/** A part holding nothing a view reads. */
const none = (): readonly Type[] => [];

/**
 * What a value keeps: a struct's fields, the fields of each of an enum's variants, the value behind
 * a shared struct, and what an extern type's `@Holds` names (§5.5), else its type arguments, which
 * stand for the values the runtime or the host keeps in it.
 */
export function heldView(reader: HeldReader): ValueView {
  return {
    nominal: (type) =>
      type.entity.declaration.kind === 'ExternStructDeclaration'
        ? reader.externHeldOf(type)
        : checkedFieldTypes(reader, type),
    match: none,
    function: none,
  };
}

/**
 * What code handling a value may come to hold (proposal 8, Rule 2): a declared type's fields as
 * written, so no field typed by its default is checked to find it (value-kinds.ts), but one the
 * expansion rule cuts, and every type argument of an extern type whatever its `@Holds` says, since
 * a native may give back a value of an argument the handle only watches, as `deref` does; an
 * unreduced type `match` any of its cases' types (§4.6), unless its reductions never end.
 */
export function handledView(reader: WrittenReader): ValueView {
  return {
    nominal: (type) => writtenFieldTypes(reader, type),
    match: (type) => caseTypesOf(reader, type),
    function: none,
  };
}

/**
 * What a value's layout reads (§8.1): a declared type's fields, its shared value's and its
 * variants', an extern type's arguments, and a function type's parameters and result, which its
 * calls lay out.
 */
export function laidOutView(reader: FieldReader): ValueView {
  return {
    nominal: (type) => checkedFieldTypes(reader, type),
    match: none,
    function: (type) => [...type.parameters.map((parameter) => parameter.type), type.result],
  };
}

/** The types of the parts a declared type's values hold, as checked and instantiated. */
function checkedFieldTypes(reader: FieldReader, type: NominalType): readonly Type[] {
  if (type.entity.declaration.kind === 'SharedStructDeclaration') {
    return reader.sharedValueOf(type)?.fields.map((field) => field.type) ?? [];
  }
  const parts = nominalPartsOf(reader, type);
  switch (parts.kind) {
    case 'fields':
      return parts.fields;
    case 'variants':
      return parts.variants.flatMap((variant) => variant.fields);
    case 'opaque':
      return type.arguments;
    default: {
      const unhandled: never = parts;
      return unhandled;
    }
  }
}

/** The written types of a declared type's fields, its type arguments instantiating them. */
function writtenFieldTypes(reader: WrittenReader, type: NominalType): readonly Type[] {
  const { declaration } = type.entity;
  if (declaration.kind === 'ExternStructDeclaration') {
    return type.arguments;
  }
  const fields = writtenFieldGroups(declaration).flatMap((row) => row.fields);
  const module = reader.moduleOf(declaration);
  const substitution = substitutionFor(
    typeParametersOf(declaration.typeParameters),
    type.arguments,
  );
  return fields.flatMap((field) =>
    field.type !== undefined && !reader.isEndlessField(declaration, field)
      ? [substitute(reader.resolveType(module, field.type), substitution, reader.typeRules)]
      : [],
  );
}

/** The types each case of `type`'s `match` gives, as its arguments instantiate them (§4.6). */
function caseTypesOf(reader: WrittenReader, type: MatchType): readonly Type[] {
  const form = reader.typeMatches.typeMatchOf(type.declaration);
  if (form === undefined || reader.typeMatches.isEndless(type.declaration)) {
    return [];
  }
  const substitution = substitutionFor(typeParametersOf(form.parameters), type.arguments);
  return form.cases.map(({ node }) =>
    substitute(
      reader.typeMatches.caseTypeOf(type.declaration, node),
      substitution,
      reader.typeRules,
    ),
  );
}

/** The parts a value of each kind of type holds one level down (`heldPartsOf`). */
const partsByKind: Handlers<ValueView, Type, [], readonly Type[]> = {
  recursive: (view, type) => heldPartsOf(view, unfolded(type)),
  tuple: (_, type) => type.elements,
  anonymous: (_, type) => type.fields.map((field) => field.type),
  union: (_, type) => type.members,
  meet: (_, type) => guaranteedTypesOf(type),
  difference: (_, type) => guaranteedTypesOf(type),
  nominal: (view, type) => view.nominal(type),
  mapped: (_, type) => [...type.named.map((field) => field.type), type.value],
  match: (view, type) => view.match(type),
  function: (view, type) => view.function(type),
  primitive: none,
  literal: none,
  parameter: none,
  variable: none,
  associated: none,
  field: none,
  keys: none,
  any: none,
  error: none,
};

/** What a value of `type` holds one level down, as `view` reads it (the banner). */
export function heldPartsOf(view: ValueView, type: Type): readonly Type[] {
  const parts = handlerOf(partsByKind, type)(view, type);
  return view.boundedFields !== undefined && isOpaque(type)
    ? [...parts, ...view.boundedFields(type)]
    : parts;
}

/**
 * How a property folds over what a value holds: what each part says itself, and how parts'
 * answers combine.
 */
export interface ValueFold<A> {
  /** What `part`, reached again on its own path, says, never walked into again (the banner). */
  readonly again: (part: Type) => A;
  /** What `part` says itself, apart from what it holds. */
  readonly own: (part: Type) => A;
  /** What two answers say together, of parts a value holds side by side. */
  readonly join: (first: A, second: A) => A;
  /** What a meet's sides say together, as a value of each; `join` unless given. */
  readonly meet?: (sides: readonly A[]) => A;
  /** Whether the walk goes into what `part` holds; always unless given. */
  readonly enters?: (part: Type) => boolean;
  /** What `held`, said of a part `part` holds, says of `part`; `held` unless given. */
  readonly through?: (part: Type, held: A) => A;
  /** Whether no part can change `answer` any more, so the walk stops; never unless given. */
  readonly settled?: (answer: A) => boolean;
}

/** What `fold` says of a value of `type`, over every part it holds as `view` reads them. */
export function foldValue<A>(view: ValueView, type: Type, fold: ValueFold<A>): A {
  return new ValueWalk(view, fold).step(type);
}

/**
 * One fold's walk: the view it reads parts through, the types on its path by key with how deep
 * each stands, and the answers resting on no type still on it, which every later path reuses.
 */
class ValueWalk<A> {
  readonly #view: ValueView;
  readonly #fold: ValueFold<A>;
  readonly #path = new Map<string, number>();
  readonly #settled = new Map<string, A>();
  /** How deep the highest type on the path stands that the step running now reached again. */
  #restsOn = Number.POSITIVE_INFINITY;

  constructor(view: ValueView, fold: ValueFold<A>) {
    this.#view = view;
    this.#fold = fold;
  }

  /** What `type` and everything it holds say, unless reached again (the banner). */
  step(type: Type): A {
    const key = typeKeys.typeKey(type);
    const settled = this.#settled.get(key);
    if (settled !== undefined || this.#settled.has(key)) {
      return settled as A;
    }
    const onPath = this.#path.get(key);
    if (onPath !== undefined) {
      this.#restsOn = Math.min(this.#restsOn, onPath);
      return this.#fold.again(type);
    }
    const depth = this.#path.size;
    const outer = this.#restsOn;
    this.#path.set(key, depth);
    this.#restsOn = Number.POSITIVE_INFINITY;
    try {
      const answer = this.#body(type);
      // An answer reaching no type above it on the path holds wherever `type` is reached.
      if (this.#restsOn >= depth) {
        this.#settled.set(key, answer);
      }
      return answer;
    } finally {
      this.#path.delete(key);
      this.#restsOn = Math.min(outer, this.#restsOn < depth ? this.#restsOn : outer);
    }
  }

  /** What `type` says itself, joined with what its parts say. */
  #body(type: Type): A {
    const fold = this.#fold;
    const own = fold.own(type);
    if (fold.settled?.(own) === true || fold.enters?.(type) === false) {
      return own;
    }
    if (type.kind === 'recursive') {
      return fold.join(own, this.#body(unfolded(type)));
    }
    if (type.kind === 'meet' && fold.meet !== undefined) {
      return fold.join(own, fold.meet(type.parts.map((side) => this.step(side))));
    }
    let answer = own;
    for (const part of heldPartsOf(this.#view, type)) {
      const held = this.step(part);
      answer = fold.join(answer, fold.through?.(type, held) ?? held);
      if (fold.settled?.(answer) === true) {
        break;
      }
    }
    return answer;
  }
}

/** The first known stored part matching `picks`, including `type` itself and fields its bounds guarantee. */
export function heldType(
  reader: HeldReader & Pick<CheckerContext, 'typeRules'>,
  type: Type,
  picks: (part: Type) => boolean,
): Type | undefined {
  const rules = reader.typeRules;
  const view: ValueView = {
    ...heldView(reader),
    // A literal row key establishes a stored field. Other keys and trait getters promise no storage.
    boundedFields: (part) =>
      membersOf(rules.keysOf(part, [])).flatMap((key) =>
        key.kind === 'literal' ? (rules.fieldType(part, key) ?? []) : [],
      ),
  };
  return foldValue<Type | undefined>(view, type, {
    again: () => undefined,
    own: (part) => (picks(part) ? part : undefined),
    join: (first, second) => first ?? second,
    settled: (found) => found !== undefined,
  });
}

/** Every type a value of `type` keeps, itself first, each once. */
export function heldTypes(reader: HeldReader, type: Type): readonly Type[] {
  return typesHeld(heldView(reader), type);
}

/** Every type a value of `type` holds as `view` reads them, itself first, each once. */
export function typesHeld(view: ValueView, type: Type): readonly Type[] {
  // Each part is listed as the walk reaches it, which is the order `own` is asked in.
  const held: Type[] = [];
  foldValue<undefined>(view, type, {
    again: () => undefined,
    own: (part) => {
      held.push(part);
    },
    join: () => undefined,
  });
  return held;
}
